/**
 * Character creation rules (rulebook chapter 1), as pure functions over a plain "state" object, so
 * they can be unit tested in Node. The creator app (apps/character-creator.mjs) owns the state,
 * the Foundry rolls and the compendium lookups; this file only does the maths and the checks.
 *
 * Book content (origins, names, professions, starting gear...) is not here: it comes from a
 * content module's chargen data file (see loadCreationData in the app).
 */
import { ATTRIBUTES, SKILLS, HUMANITY_TYPES, SOCIAL_STATUS, CONCEPTS, RINGER_CASTES, CREATION } from "../config.mjs";
import { derivedStats, repBand, startingRep, contactPool } from "../dice/math.mjs";

export const STEPS = ["background", "identity", "concept", "attributes", "skills", "augments", "gear", "contacts", "review"];
export const ATTRIBUTE_SKILLS = Object.keys(SKILLS).filter(k => k !== "drive");
export const STATUS_ORDER = ["exile", "cop", "punk", "citizen", "corp", "elite"];
export const AUGMENT_PACKAGES = {
  consumer2: { kind: "cybernetic", spec: "consumer", count: 2 },
  military1: { kind: "cybernetic", spec: "military", count: 1 },
  bio1: { kind: "biomorphic", count: 1 }
};

/** A fresh creator state. */
export function initialState() {
  return {
    step: 0,
    humanity: "", caste: "", neoConversion: "",
    statusRoll: null, status: "", downgraded: false,
    origin: "", corpAuthority: "", crewTheme: "",
    name: "", handle: "", age: "", apparentAge: "",
    appearance: { hair: "", face: "", clothes: "", affectation: "", chassis: "", description: "" },
    concept: "", profession: "", professionName: "", requiredSkill: "", ability: "",
    pride: "", problem: "", purpose: "",
    relationships: [],
    attributes: { body: 8, flex: 8, tech: 8, cool: 8 },
    skillUps: ["", ""], citizenSkill: "", casteSkill: "", fabDownSkill: "",
    lifestyle: { lifestyle: "", dressCode: "", accommodations: "", nor: false },
    generalTalent: "",
    augmentPackage: "consumer2", augmentPicks: ["", ""], fabAugment: "", crewAugment: "",
    gear: [], crewGear: {},
    contacts: []
  };
}

/** Find the key whose [min, max] roll range holds n. */
export function lookupRoll(table, n) {
  return Object.entries(table).find(([, v]) => n >= v.roll[0] && n <= v.roll[1])?.[0] ?? "";
}

/** "11-12" or "16" against a D66/D12 result. */
export function inRollText(text, n) {
  const [a, b = a] = String(text).split("-").map(Number);
  return n >= a && n <= b;
}

/** Social status from a D10 roll plus the humanity status change; a downgrade moves one step down. */
export function statusFromRoll(roll, humanity, downgraded = false) {
  if (roll === null || roll === undefined || roll === "") return "";
  const total = Number(roll) + (HUMANITY_TYPES[humanity]?.status ?? 0);
  const key = lookupRoll(SOCIAL_STATUS, total);
  if (!downgraded) return key;
  return STATUS_ORDER[Math.max(0, STATUS_ORDER.indexOf(key) - 1)];
}

/** Neo age: the D100 is two digit dice (higher die is the tens); apparent age adds their sum. */
export function neoAge(d1, d2) {
  const hi = Math.max(d1, d2), lo = Math.min(d1, d2);
  const d100 = (hi * 10 + lo) || 100;
  return { age: 17 + d100, apparent: 17 + d1 + d2 };
}

/* -------------------------------------------- */
/*  Attributes                                  */
/* -------------------------------------------- */

/** Steps a PC must spend on attributes (2, +1 Fabricant, -1 Ringer). */
export function attributeBudget(humanity) {
  return CREATION.attributeSteps + (HUMANITY_TYPES[humanity]?.attributeSteps ?? 0);
}

export function attributeMax(key, concept) {
  return CONCEPTS[concept]?.key === key ? CREATION.keyAttributeMax : CREATION.attributeMax;
}

/**
 * Check the chosen attribute dice.
 * Net steps above D8 must equal the budget. Only one attribute may be traded down to D6 for an
 * extra step (a Ringer's forced step down may take a second one there). Only the key attribute
 * can reach D12.
 */
export function checkAttributes(state) {
  const budget = attributeBudget(state.humanity);
  const base = CREATION.attributeBase;
  let ups = 0, downs = 0;
  const errors = [];
  for (const key of Object.keys(ATTRIBUTES)) {
    const v = Number(state.attributes[key]);
    const max = attributeMax(key, state.concept);
    if (v > max) errors.push({ key: "TS.Create.Err.AttributeMax", data: { attribute: key, max } });
    if (v < 6) errors.push({ key: "TS.Create.Err.AttributeMin", data: { attribute: key } });
    if (v > base) ups += (v - base) / 2;
    if (v < base) downs += (base - v) / 2;
  }
  const maxDowns = 1 + (state.humanity === "ringer" ? 1 : 0);
  if (downs > maxDowns) errors.push({ key: "TS.Create.Err.AttributeTrade", data: { n: maxDowns } });
  const spent = ups - downs;
  if (spent !== budget) errors.push({ key: "TS.Create.Err.AttributeSteps", data: { left: budget - spent } });
  return { budget, spent, left: budget - spent, errors };
}

/* -------------------------------------------- */
/*  Skills                                      */
/* -------------------------------------------- */

/** Starting skill dice before any chosen steps: D6, key attribute skills D8, required skill D10. */
export function baseSkills(state) {
  const key = CONCEPTS[state.concept]?.key;
  const out = {};
  for (const [k, s] of Object.entries(SKILLS)) out[k] = s.attribute === key ? CREATION.keySkillBase : CREATION.skillBase;
  if (state.requiredSkill && out[state.requiredSkill] !== undefined) {
    out[state.requiredSkill] = Math.max(out[state.requiredSkill], CREATION.requiredSkill);
  }
  return out;
}

/** The fixed skill step from the crew theme, if any. */
export function crewSkill(state, data) {
  const theme = data?.crewThemes?.[Number(state.crewTheme)];
  return (state.crewTheme !== "" && theme?.skill) || "";
}

/** Every skill step the PC gets, as a list of { skill, steps, source }. */
export function skillSteps(state, data) {
  const out = [];
  for (const s of state.skillUps) if (s) out.push({ skill: s, steps: 1, source: "general" });
  const crew = crewSkill(state, data);
  if (crew) out.push({ skill: crew, steps: 1, source: "crew" });
  if (state.status === "citizen" && state.citizenSkill) out.push({ skill: state.citizenSkill, steps: 1, source: "citizen" });
  if (state.humanity === "ringer" && state.casteSkill) out.push({ skill: state.casteSkill, steps: 1, source: "caste" });
  if (state.humanity === "fabricant" && state.fabDownSkill) out.push({ skill: state.fabDownSkill, steps: -1, source: "fabricant" });
  return out;
}

/** Final skill dice and the problems with them. */
export function checkSkills(state, data) {
  const values = baseSkills(state);
  const steps = skillSteps(state, data);
  for (const s of steps) if (values[s.skill] !== undefined) values[s.skill] += s.steps * 2;
  const errors = [];
  const ups = state.skillUps.filter(Boolean);
  if (ups.length < CREATION.skillSteps) errors.push({ key: "TS.Create.Err.SkillSteps", data: { left: CREATION.skillSteps - ups.length } });
  if (new Set(ups).size !== ups.length) errors.push({ key: "TS.Create.Err.SkillSame" });
  if (!state.requiredSkill) errors.push({ key: "TS.Create.Err.Required" });
  if (state.status === "citizen" && !state.citizenSkill) errors.push({ key: "TS.Create.Err.Citizen" });
  if (state.humanity === "ringer" && !state.casteSkill) errors.push({ key: "TS.Create.Err.Caste" });
  if (state.humanity === "fabricant" && !state.fabDownSkill) errors.push({ key: "TS.Create.Err.FabSkill" });
  const casteAttr = RINGER_CASTES[state.caste]?.attribute;
  if (state.casteSkill && casteAttr && SKILLS[state.casteSkill]?.attribute !== casteAttr) {
    errors.push({ key: "TS.Create.Err.CasteSkill", data: { attribute: casteAttr } });
  }
  if (state.citizenSkill && SKILLS[state.citizenSkill]?.attribute !== "tech") errors.push({ key: "TS.Create.Err.Citizen" });
  for (const [k, v] of Object.entries(values)) {
    const max = (state.humanity === "ringer" && k === state.casteSkill) ? CREATION.ringerSkillMax : CREATION.skillMax;
    if (v > max) errors.push({ key: "TS.Create.Err.SkillMax", data: { skill: k, max } });
    if (v < 6) errors.push({ key: "TS.Create.Err.SkillMin", data: { skill: k } });
  }
  return { values, steps, errors };
}

/* -------------------------------------------- */
/*  Rep, Cred, Style, contacts, lifestyle       */
/* -------------------------------------------- */

const abilityEffect = state => CREATION.abilityEffects[state.ability] ?? {};

/** Rep, Cred, Style, Contact Pool and track bonuses that follow from the choices. */
export function derived(state, data) {
  const status = SOCIAL_STATUS[state.status];
  const theme = state.crewTheme !== "" ? data?.crewThemes?.[Number(state.crewTheme)] : null;
  const rep = startingRep(status?.rep ?? 0, CONCEPTS[state.concept]?.rep ?? 0, HUMANITY_TYPES[state.humanity]?.rep ?? 0) + (theme?.rep ?? 0);
  const band = repBand(rep);
  const effect = abilityEffect(state);
  const style = (CREATION.statusEffects[state.status]?.style ?? 0) + (effect.style ?? 0);
  const contactBonus = effect.contacts ?? 0;
  const pool = contactPool(state.status === "corp", band.contactBonus + contactBonus);
  const stats = derivedStats(state.attributes);
  return {
    rep, cred: band.rating, renown: band.renown, style, contactBonus, contactPool: pool,
    firewallBonus: effect.firewall ?? 0,
    health: stats.health, resolve: stats.resolve, firewall: stats.firewall + (effect.firewall ?? 0),
    augmentLimit: stats.augmentLimit, carryCapacity: stats.carryCapacity
  };
}

/** Rep cost of the chosen lifestyle, dress code and accommodation, after status discounts. */
export function lifestyleCost(state, data) {
  const t = data?.lifestyle;
  if (!t) return { cost: 0, items: [] };
  const pick = (list, name) => list?.find(o => o.name === name);
  const life = pick(t.lifestyle, state.lifestyle.lifestyle);
  const dress = pick(t.dressCode, state.lifestyle.dressCode);
  const home = pick(t.accommodations, state.lifestyle.accommodations);
  let lifeCost = life?.rep ?? 0;
  // Elite: one free step of lifestyle (pay for the level below).
  if (life && CREATION.statusEffects[state.status]?.lifestyleStep) {
    const i = t.lifestyle.indexOf(life);
    lifeCost = i > 0 ? t.lifestyle[i - 1].rep : 0;
  }
  // Exile: a homestead for free.
  const homeCost = (state.status === "exile" && home?.name === "Homestead") ? 0 : (home?.rep ?? 0);
  const nor = state.lifestyle.nor && home && home.name !== "Homestead" ? (t.norSurcharge ?? 0) : 0;
  return { cost: lifeCost + (dress?.rep ?? 0) + homeCost + nor, life, dress, home };
}

/** Contact ranks spent against the pool. */
export function checkContacts(state, data) {
  const pool = derived(state, data).contactPool;
  const spent = state.contacts.reduce((n, c) => n + Math.max(0, Number(c.rank) || 0), 0);
  const errors = [];
  if (spent > pool) errors.push({ key: "TS.Create.Err.Contacts", data: { pool } });
  for (const c of state.contacts) {
    if (Number(c.rank) > CREATION.contactRankMax || Number(c.rank) < 1) errors.push({ key: "TS.Create.Err.ContactRank" });
  }
  return { pool, spent, left: pool - spent, errors };
}

/* -------------------------------------------- */
/*  Step checks                                 */
/* -------------------------------------------- */

/** Problems that block leaving a step (as i18n keys with data). */
export function stepErrors(step, state, data) {
  const e = [];
  switch (STEPS[step]) {
    case "background":
      if (!state.humanity) e.push({ key: "TS.Create.Err.Humanity" });
      if (state.humanity === "ringer" && !state.caste) e.push({ key: "TS.Create.Err.CastePick" });
      if (!state.status) e.push({ key: "TS.Create.Err.Status" });
      break;
    case "identity":
      if (!state.name.trim()) e.push({ key: "TS.Create.Err.Name" });
      break;
    case "concept":
      if (!state.concept) e.push({ key: "TS.Create.Err.Concept" });
      if (!state.professionName.trim()) e.push({ key: "TS.Create.Err.Profession" });
      if (!state.requiredSkill) e.push({ key: "TS.Create.Err.Required" });
      break;
    case "attributes": {
      e.push(...checkAttributes(state).errors);
      const rep = derived(state, data).rep;
      if (lifestyleCost(state, data).cost > rep) e.push({ key: "TS.Create.Err.Lifestyle", data: { rep } });
      break;
    }
    case "skills":
      e.push(...checkSkills(state, data).errors);
      break;
    case "contacts":
      e.push(...checkContacts(state, data).errors);
      break;
  }
  return e;
}

/** Every problem across all steps, with the step index. */
export function allErrors(state, data) {
  return STEPS.flatMap((s, i) => stepErrors(i, state, data).map(err => ({ ...err, step: i })));
}

/* -------------------------------------------- */
/*  Output                                      */
/* -------------------------------------------- */

/** The character's system data from the state. Items are built by the app. */
export function actorSystem(state, data) {
  const d = derived(state, data);
  const skills = checkSkills(state, data).values;
  const life = lifestyleCost(state, data);
  const others = state.relationships.filter(r => r.pc || r.relationship);
  const relationships = Array.from({ length: Math.max(5, others.length) }, (_, i) => ({
    pc: others[i]?.pc ?? "", relationship: others[i]?.relationship ?? "",
    ally: others[i]?.bond === "ally", rival: others[i]?.bond === "rival"
  }));
  const theme = state.crewTheme !== "" ? data?.crewThemes?.[Number(state.crewTheme)] : null;
  return {
    handle: state.handle,
    attributes: Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, { max: Number(state.attributes[k]) }])),
    skills: Object.fromEntries(Object.entries(skills).map(([k, v]) => [k, { value: v }])),
    firewall: { damage: 0, bonus: d.firewallBonus },
    health: { damage: 0, bonus: 0 },
    resolve: { damage: 0, bonus: 0 },
    background: {
      humanity: state.humanity, socialStatus: state.status, origin: state.origin, corpAuthority: state.corpAuthority,
      crewTheme: theme?.name ?? "",
      lifestyle: life.life?.name ?? "", dressCode: life.dress?.name ?? "",
      accommodations: [life.home?.name, state.lifestyle.nor && life.home ? "NOR" : ""].filter(Boolean).join(", ")
    },
    concept: state.concept,
    profession: state.professionName,
    abilities: state.ability,
    pride: { text: state.pride, used: false, lost: false },
    problem: state.problem,
    purpose: state.purpose,
    rep: { value: d.rep },
    cred: { value: d.cred, checksUsed: 0 },
    style: { value: d.style, start: d.style },
    contactBonus: d.contactBonus,
    relationships,
    appearance: {
      hair: state.appearance.hair, face: state.appearance.face, clothes: state.appearance.clothes,
      affectation: state.appearance.affectation, age: String(state.age ?? ""),
      description: [state.appearance.chassis, state.apparentAge ? `Appears ${state.apparentAge}` : "", state.appearance.description]
        .filter(Boolean).join(". ")
    }
  };
}

/** Background notes that the sheet has no field for (debts, favors, free extras). */
export function backgroundNotes(state, data) {
  const notes = [];
  if (state.humanity === "neo") notes.push("TS.Create.Note.NeoDebt");
  if (state.humanity === "fabricant") notes.push("TS.Create.Note.FabPush");
  if (state.status === "cop") notes.push("TS.Create.Note.CopFavor");
  if (state.status === "punk") notes.push("TS.Create.Note.PunkStyle");
  if (state.status === "exile") notes.push("TS.Create.Note.ExileHome");
  if (state.status === "elite") notes.push("TS.Create.Note.EliteLife");
  return notes;
}
