import { test } from "node:test";
import assert from "node:assert/strict";
import * as CG from "../module/helpers/chargen.mjs";

const crewData = {
  crewThemes: [
    { roll: "1", name: "Rockstar", rep: 1 },
    { roll: "2", name: "RPR Unit", skill: "melee" }
  ],
  lifestyle: {
    lifestyle: [{ name: "Scavenger", rep: 0 }, { name: "Subsistence", rep: 1 }, { name: "Moderate", rep: 2 }, { name: "Wealthy", rep: 4 }],
    dressCode: [{ name: "Secondhand/Refurb", rep: 0 }, { name: "Designer", rep: 2 }],
    accommodations: [{ name: "Homestead", rep: 2 }, { name: "Squat", rep: 0 }, { name: "Corporate Dwell", rep: 4 }],
    norSurcharge: 5
  }
};
const keys = errs => errs.map(e => e.key);

test("roll tables", () => {
  assert.equal(CG.lookupRoll({ a: { roll: [1, 2] }, b: { roll: [3, 5] } }, 4), "b");
  assert.ok(CG.inRollText("11-12", 12));
  assert.ok(CG.inRollText("16", 16));
  assert.ok(!CG.inRollText("13-15", 16));
});

test("social status is the D10 plus the humanity change, and can be downgraded one level", () => {
  assert.equal(CG.statusFromRoll(7, "human"), "citizen"); // 7 + 1 = 8
  assert.equal(CG.statusFromRoll(9, "neo"), "elite"); // 9 + 2 = 11
  assert.equal(CG.statusFromRoll(1, "ringer"), "exile"); // 0
  assert.equal(CG.statusFromRoll(10, "fabricant"), "corp");
  assert.equal(CG.statusFromRoll(10, "fabricant", true), "citizen");
  assert.equal(CG.statusFromRoll(0, "fabricant", true), "exile");
  assert.equal(CG.statusFromRoll(null, "human"), "");
});

test("neo age follows the book's example", () => {
  assert.deepEqual(CG.neoAge(6, 5), { age: 82, apparent: 28 });
  assert.deepEqual(CG.neoAge(0, 0), { age: 117, apparent: 17 });
});

test("attribute steps: two to spend, key attribute alone can reach D12, one trade to D6", () => {
  const s = CG.initialState();
  s.humanity = "human"; s.concept = "active"; // key FLEX
  assert.deepEqual(keys(CG.checkAttributes(s).errors), ["TS.Create.Err.AttributeSteps"]);
  s.attributes.flex = 12;
  assert.equal(CG.checkAttributes(s).errors.length, 0);
  s.attributes.flex = 10; s.attributes.body = 10;
  assert.equal(CG.checkAttributes(s).errors.length, 0);
  s.attributes = { body: 12, flex: 8, tech: 8, cool: 8 };
  assert.ok(keys(CG.checkAttributes(s).errors).includes("TS.Create.Err.AttributeMax"));
  // Trade: Cool to D6 buys a third step.
  s.attributes = { body: 10, flex: 12, tech: 8, cool: 6 };
  assert.equal(CG.checkAttributes(s).errors.length, 0);
  // Two trades is one too many for a human.
  s.attributes = { body: 12, flex: 12, tech: 6, cool: 6 };
  assert.ok(keys(CG.checkAttributes(s).errors).includes("TS.Create.Err.AttributeTrade"));
});

test("Fabricants get a third attribute step, Ringers lose one", () => {
  const s = CG.initialState();
  s.concept = "tank"; // key BODY
  s.humanity = "fabricant";
  s.attributes = { body: 12, flex: 10, tech: 8, cool: 8 };
  assert.equal(CG.checkAttributes(s).errors.length, 0);
  s.humanity = "ringer";
  s.attributes = { body: 10, flex: 8, tech: 8, cool: 8 };
  assert.equal(CG.checkAttributes(s).errors.length, 0);
  s.attributes = { body: 12, flex: 10, tech: 6, cool: 6 }; // forced step down plus one trade
  assert.equal(CG.checkAttributes(s).errors.length, 0);
});

test("skills: D6, key skills D8, required D10, two different steps, cap D10", () => {
  const s = CG.initialState();
  s.humanity = "human"; s.concept = "active"; s.requiredSkill = "shoot";
  const base = CG.baseSkills(s);
  assert.equal(base.agility, 8);
  assert.equal(base.stealth, 8);
  assert.equal(base.shoot, 10);
  assert.equal(base.force, 6);
  assert.equal(base.drive, 6);
  s.skillUps = ["stealth", "observe"];
  let r = CG.checkSkills(s, crewData);
  assert.equal(r.errors.length, 0);
  assert.equal(r.values.stealth, 10);
  assert.equal(r.values.observe, 8);
  s.skillUps = ["shoot", "observe"];
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.SkillMax"));
  s.skillUps = ["observe", "observe"];
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.SkillSame"));
});

test("skills: citizen TECH step, crew step, ringer caste and fabricant step down", () => {
  const s = CG.initialState();
  s.concept = "hacker"; s.requiredSkill = "datamine"; s.skillUps = ["observe", "street"];
  s.humanity = "human"; s.status = "citizen";
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.Citizen"));
  s.citizenSkill = "heal";
  s.crewTheme = "1"; // RPR: melee
  let r = CG.checkSkills(s, crewData);
  assert.equal(r.errors.length, 0);
  assert.equal(r.values.heal, 10);
  assert.equal(r.values.melee, 8);

  s.status = "punk"; s.citizenSkill = ""; s.crewTheme = "";
  s.humanity = "ringer"; s.caste = "labor";
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.Caste"));
  s.casteSkill = "datamine"; // a Ringer may take the required skill to D12
  r = CG.checkSkills(s, crewData);
  assert.equal(r.errors.length, 0);
  assert.equal(r.values.datamine, 12);
  s.casteSkill = "street";
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.CasteSkill"));

  s.humanity = "fabricant"; s.caste = ""; s.casteSkill = "";
  assert.ok(keys(CG.checkSkills(s, crewData).errors).includes("TS.Create.Err.FabSkill"));
  s.fabDownSkill = "fix";
  r = CG.checkSkills(s, crewData);
  assert.equal(r.errors.length, 0);
  assert.equal(r.values.fix, 6);
});

test("Rep, Cred, Style, contacts and Firewall from the choices", () => {
  const s = CG.initialState();
  s.status = "corp"; s.concept = "factor"; s.humanity = "neo"; // 6 + 2 + 1 = 9
  let d = CG.derived(s, crewData);
  assert.equal(d.rep, 9);
  assert.equal(d.cred, 8);
  assert.equal(d.contactPool, 5); // 4 for a Corp + 1 regional bonus
  s.ability = "Legitimate Business";
  assert.equal(CG.derived(s, crewData).contactPool, 8);
  s.crewTheme = "0"; // Rockstar +1 Rep
  assert.equal(CG.derived(s, crewData).rep, 10);
  s.status = "punk"; s.concept = "hacker"; s.ability = "Mandatory Upgrade"; s.crewTheme = "";
  d = CG.derived(s, crewData);
  assert.equal(d.style, 2);
  s.ability = "Denial of Service";
  assert.equal(CG.derived(s, crewData).firewall, 4 + 2);
});

test("lifestyle cost: Elite get a free lifestyle step, Exiles a free homestead", () => {
  const s = CG.initialState();
  s.lifestyle = { lifestyle: "Moderate", dressCode: "Designer", accommodations: "Corporate Dwell", nor: false };
  assert.equal(CG.lifestyleCost(s, crewData).cost, 8);
  s.status = "elite";
  assert.equal(CG.lifestyleCost(s, crewData).cost, 7);
  s.status = "exile";
  s.lifestyle = { lifestyle: "Subsistence", dressCode: "Secondhand/Refurb", accommodations: "Homestead", nor: false };
  assert.equal(CG.lifestyleCost(s, crewData).cost, 1);
  s.lifestyle.accommodations = "Squat"; s.lifestyle.nor = true;
  assert.equal(CG.lifestyleCost(s, crewData).cost, 6);
});

test("contacts cost one CP per rank", () => {
  const s = CG.initialState();
  s.status = "citizen"; s.concept = "active"; s.humanity = "human"; // Rep 5: pool 3
  s.contacts = [{ name: "A", rank: 2 }, { name: "B", rank: 1 }];
  assert.equal(CG.checkContacts(s, crewData).errors.length, 0);
  s.contacts.push({ name: "C", rank: 1 });
  assert.deepEqual(keys(CG.checkContacts(s, crewData).errors), ["TS.Create.Err.Contacts"]);
});

test("a finished state maps onto the character data model", () => {
  const s = CG.initialState();
  Object.assign(s, {
    humanity: "human", status: "citizen", statusRoll: 7, concept: "active", professionName: "Sniper", requiredSkill: "shoot",
    ability: "Target Practice", name: "Ash", handle: "Ash", pride: "You always hit your mark.", citizenSkill: "fix",
    skillUps: ["stealth", "endure"], attributes: { body: 8, flex: 12, tech: 8, cool: 8 },
    relationships: [{ pc: "Bug", relationship: "is your soulmate.", bond: "ally" }]
  });
  assert.equal(CG.allErrors(s, crewData).length, 0);
  const sys = CG.actorSystem(s, crewData);
  assert.equal(sys.attributes.flex.max, 12);
  assert.equal(sys.skills.shoot.value, 10);
  assert.equal(sys.skills.fix.value, 8);
  assert.equal(sys.rep.value, 5);
  assert.equal(sys.cred.value, 8);
  assert.equal(sys.background.socialStatus, "citizen");
  assert.equal(sys.relationships.length, 5);
  assert.equal(sys.relationships[0].ally, true);
  assert.equal(sys.abilities, "Target Practice");
});
