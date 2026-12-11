import { test } from "node:test";
import assert from "node:assert/strict";
import { makeData, validate, SchemaField } from "./_stubs.mjs";

const { CharacterData, NpcData, VehicleData } = await import("../module/data/actors.mjs");
const items = await import("../module/data/items.mjs");

test("a new character derives its stats from D8s", () => {
  const c = makeData(CharacterData);
  assert.equal(c.attributes.body.value, 8);
  assert.equal(c.health.max, 4);
  assert.equal(c.resolve.max, 4);
  assert.equal(c.firewall.max, 4);
  assert.equal(c.augmentLimit, 8);
  assert.equal(c.carryCapacity, 8);
  assert.equal(c.skills.observe.value, 6);
  assert.equal(c.relationships.length, 5);
  assert.equal(c.broken, false);
});

test("a Condition steps its attribute down; four Conditions break you", () => {
  const c = makeData(CharacterData, { attributes: { body: { max: 10 } }, conditions: { wounded: true } });
  assert.equal(c.attributes.body.value, 8);
  assert.equal(c.attributes.body.conditioned, true);
  const b = makeData(CharacterData, { conditions: { wounded: true, fatigued: true, confused: true, unnerved: true } });
  assert.equal(b.broken, true);
});

test("damage to zero Health breaks; permanent loss lowers max", () => {
  const c = makeData(CharacterData, { health: { damage: 4 }, resolve: { bonus: -1 } });
  assert.equal(c.health.value, 0);
  assert.equal(c.broken, true);
  assert.equal(c.resolve.max, 3);
});

test("Rep drives rating, Cred start, credit checks, DMZ Rep and contact pool", () => {
  const c = makeData(CharacterData, { rep: { value: 9 }, background: { socialStatus: "corp", humanity: "neo" }, concept: "factor" });
  assert.equal(c.rep.rating, 8);
  assert.equal(c.cred.start, 8);
  assert.equal(c.cred.checksMax, 4);
  assert.equal(c.rep.dmz, 6);
  assert.equal(c.rep.suggested, 9);
  assert.equal(c.contactPool, 5);
  const idol = makeData(CharacterData, { rep: { value: 9 }, background: { socialStatus: "elite" }, concept: "idol" });
  assert.equal(idol.rep.dmz, 9);
});

test("Pride is available only when written, unused and not lost", () => {
  assert.equal(makeData(CharacterData).pride.available, false);
  assert.equal(makeData(CharacterData, { pride: { text: "Never miss" } }).pride.available, true);
  assert.equal(makeData(CharacterData, { pride: { text: "x", used: true } }).pride.available, false);
});

test("NPCs default to no skills; vehicles wreck at zero hull", () => {
  const n = makeData(NpcData);
  assert.equal(n.skills.shoot.value, 0);
  const v = makeData(VehicleData, { hull: { value: 0, max: 3 } });
  assert.equal(v.wreckedNow, true);
});

test("weapons: broken at zero accuracy, rare rolls two accuracy dice", () => {
  const w = makeData(items.WeaponData, { spec: "rare", accuracy: 10, accuracyMax: 10 });
  assert.deepEqual(w.accuracyDice, [10, 10]);
  const b = makeData(items.WeaponData, { accuracy: 0, accuracyMax: 8 });
  assert.equal(b.broken, true);
  assert.deepEqual(b.accuracyDice, []);
});

test("datalink augments give a spec die unless shut down", () => {
  assert.equal(makeData(items.AugmentData, { kind: "datalink", spec: "military" }).datalinkDie, 10);
  assert.equal(makeData(items.AugmentData, { kind: "datalink", spec: "military", shutdown: true }).datalinkDie, 0);
  assert.equal(makeData(items.AugmentData, { kind: "cybernetic" }).datalinkDie, 0);
});

test("schema defaults validate against their own choices", () => {
  for (const M of [CharacterData, NpcData, VehicleData, ...Object.values(items)]) {
    if (!M.defineSchema) continue;
    const schema = new SchemaField(M.defineSchema());
    assert.deepEqual(validate(schema, schema.initial()), [], M.name);
  }
});
