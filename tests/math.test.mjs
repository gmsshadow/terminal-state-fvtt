import { test } from "node:test";
import assert from "node:assert/strict";
import {
  successesFor, stepUp, stepDown, stepBy, effectiveAttribute, buildBaseDice, summarise, pushMask, attackDamage, isCrit,
  armorResult, checkAfter, derivedStats, repBand, creditChecksPerSession, startingRep, contactPool, attributeAdvanceCost,
  conceptAdvanceCost, opposed
} from "../module/dice/math.mjs";

const sizes = r => r.dice.map(d => `${d.source[0]}${d.size}`).join(" ");

test("successes: 6-9 is one, 10+ is two", () => {
  assert.deepEqual([1, 5, 6, 9, 10, 12].map(successesFor), [0, 0, 1, 1, 2, 2]);
});

test("steps: D6 down is gone, D12 up stays", () => {
  assert.equal(stepUp(6), 8);
  assert.equal(stepUp(12), 12);
  assert.equal(stepDown(6), 0);
  assert.equal(stepDown(10), 8);
  assert.equal(stepBy(8, -2), 0);
  assert.equal(stepBy(6, 3), 12);
  assert.equal(effectiveAttribute(10, 1), 8);
});

test("positive modifiers step up the higher die first", () => {
  assert.equal(sizes(buildBaseDice({ attribute: 8, skill: 6, modifier: 1 })), "a10 s6");
  assert.equal(sizes(buildBaseDice({ attribute: 8, skill: 6, modifier: 3 })), "a12 s8");
  assert.equal(sizes(buildBaseDice({ attribute: 6, skill: 10, modifier: 2 })), "a8 s12");
});

test("steps past two D12s become Style", () => {
  const r = buildBaseDice({ attribute: 12, skill: 10, modifier: 3 });
  assert.equal(sizes(r), "a12 s12");
  assert.equal(r.bonusStyle, 2);
});

test("negative modifiers step down the lower die first and remove D6s", () => {
  assert.equal(sizes(buildBaseDice({ attribute: 10, skill: 8, modifier: -1 })), "a10 s6");
  assert.equal(sizes(buildBaseDice({ attribute: 10, skill: 6, modifier: -1 })), "a10");
  assert.equal(sizes(buildBaseDice({ attribute: 10, skill: 6, modifier: -3 })), "a6");
});

test("no dice left: a desperate 2D6 that needs both 6+", () => {
  const r = buildBaseDice({ attribute: 6, skill: 6, modifier: -4 });
  assert.equal(r.noDice, true);
  assert.equal(r.dice.length, 2);
  const roll = (a, b) => summarise([{ source: "attribute", size: 6, result: a }, { source: "skill", size: 6, result: b }], { noDice: true });
  assert.equal(roll(6, 5).successes, 0);
  assert.equal(roll(6, 6).successes, 1);
});

test("mishap only when every base die shows 1; accuracy dice don't count", () => {
  const dice = [{ source: "attribute", size: 8, result: 1 }, { source: "skill", size: 8, result: 1 }, { source: "accuracy", size: 8, result: 7 }];
  const s = summarise(dice);
  assert.equal(s.mishap, true);
  assert.equal(s.successes, 1);
  assert.equal(summarise([{ source: "attribute", size: 8, result: 1 }, { source: "skill", size: 8, result: 3 }]).mishap, false);
  assert.equal(summarise([{ source: "attribute", size: 8, result: 1 }]).mishap, true);
});

test("style, help and converted successes", () => {
  const dice = [{ source: "attribute", size: 10, result: 10 }, { source: "skill", size: 8, result: 2 }];
  assert.equal(summarise(dice, { autoSuccess: 2 }).successes, 4);
  assert.equal(summarise(dice, { converted: 1 }).successes, 1);
});

test("push re-rolls base dice that are not successes, never accuracy/datalink", () => {
  const dice = [
    { source: "attribute", size: 8, result: 7 }, { source: "skill", size: 8, result: 3 },
    { source: "accuracy", size: 8, result: 2 }, { source: "datalink", size: 6, result: 1 }
  ];
  assert.deepEqual(pushMask(dice), [false, true, false, false]);
});

test("damage, crits, armor and checks", () => {
  assert.equal(attackDamage(3, 1), 3);
  assert.equal(attackDamage(3, 3), 5);
  assert.equal(attackDamage(3, 0), 0);
  assert.equal(isCrit(3, 3), true);
  assert.equal(isCrit(2, 3), false);
  assert.deepEqual(armorResult(4, [7, 1]), { damage: 3, blocked: 1, degrade: 1 });
  assert.deepEqual(armorResult(1, [7, 1]), { damage: 0, blocked: 1, degrade: 0 });
  assert.deepEqual(armorResult(5, [10, 3]), { damage: 3, blocked: 2, degrade: 0 });
  assert.equal(checkAfter(8, [1, 1]), 0);
  assert.equal(checkAfter(10, [1, 5]), 8);
  assert.equal(checkAfter(10, [4, 5]), 10);
});

test("derived stats follow the sheet formulas", () => {
  assert.deepEqual(derivedStats({ body: 10, flex: 8, tech: 6, cool: 12 }), {
    health: 4, resolve: 4, firewall: 3, augmentLimit: 11, carryCapacity: 8
  });
});

test("rep bands, credit checks, contacts", () => {
  assert.equal(repBand(0).rating, 0);
  assert.equal(repBand(4).rating, 6);
  assert.equal(repBand(5).rating, 8);
  assert.equal(repBand(14).rating, 10);
  assert.equal(repBand(20).rating, 12);
  assert.equal(creditChecksPerSession(5), 2);
  assert.equal(creditChecksPerSession(20), 6);
  assert.equal(startingRep(3, -1, 0), 2);
  assert.equal(startingRep(6, 2, 1), 9);
  assert.equal(contactPool(true, 1), 5);
  assert.equal(contactPool(false, -1), 1);
});

test("advancement costs", () => {
  assert.equal(attributeAdvanceCost(6), 24);
  assert.equal(attributeAdvanceCost(8), 30);
  assert.equal(attributeAdvanceCost(10), 36);
  assert.equal(attributeAdvanceCost(12), 0);
  assert.equal(conceptAdvanceCost(2), 10);
  assert.equal(conceptAdvanceCost(3), 15);
});

test("opposed: ties fail", () => {
  assert.deepEqual(opposed(2, 2), { net: 0, win: false, tie: true });
  assert.equal(opposed(3, 1).net, 2);
});
