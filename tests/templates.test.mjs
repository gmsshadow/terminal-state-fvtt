import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";

const root = path.resolve(import.meta.dirname, "../templates");
const files = fs.readdirSync(root, { recursive: true }).filter(f => f.endsWith(".hbs")).map(f => f.replace(/\\/g, "/"));
const moduleDir = path.resolve(root, "../module");
const code = fs.readdirSync(moduleDir, { recursive: true }).filter(f => f.endsWith(".mjs"))
  .map(f => fs.readFileSync(path.join(moduleDir, f), "utf8")).join("\n");

test("every template parses", () => {
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    assert.doesNotThrow(() => Handlebars.precompile(src), `template ${f}`);
  }
});

test("every template referenced in code exists, and every template is preloaded", () => {
  const refs = [...code.matchAll(/\$\{TEMPLATES\}\/([\w/-]+\.hbs)/g)].map(m => m[1]);
  for (const r of refs) assert.ok(fs.existsSync(path.join(root, r)), `missing ${r}`);
  const src = fs.readFileSync(path.join(moduleDir, "helpers/handlebars.mjs"), "utf8");
  const listed = JSON.parse(src.match(/TEMPLATE_PATHS = (\[[\s\S]*?\]);/)[1]);
  for (const p of listed) assert.ok(fs.existsSync(path.join(root, `${p}.hbs`)), `missing ${p}.hbs`);
  for (const f of files) assert.ok(listed.includes(f.replace(/\.hbs$/, "")), `${f} not preloaded`);
});

test("partials used in templates are registered", () => {
  const used = new Set();
  for (const f of files) for (const m of fs.readFileSync(path.join(root, f), "utf8").matchAll(/\{\{>\s*([\w.]+)/g)) used.add(m[1]);
  for (const name of used) assert.ok(["ts.attributes", "ts.tracks", "ts.weapons"].includes(name), `unknown partial ${name}`);
});

test("sheet parts have a single root element", () => {
  for (const f of files.filter(f => /^(actor|item)\//.test(f) && !f.includes("parts"))) {
    const src = fs.readFileSync(path.join(root, f), "utf8").replace(/\{\{!--[\s\S]*?--\}\}/g, "").trim();
    const tag = src.match(/^<(\w+)/)?.[1];
    assert.ok(tag, `${f} starts with an element`);
    assert.ok(src.endsWith(`</${tag}>`), `${f} ends with </${tag}>`);
  }
});

test("every TS.* localisation key used exists in en.json", () => {
  const lang = JSON.parse(fs.readFileSync(path.resolve(root, "../lang/en.json"), "utf8"));
  const has = key => key.split(".").reduce((o, k) => o?.[k], lang) !== undefined;
  const text = code + files.map(f => fs.readFileSync(path.join(root, f), "utf8")).join("\n");
  const keys = new Set([...text.matchAll(/["'`](TS\.[A-Za-z0-9_.]+[A-Za-z0-9_])["'`]/g)].map(m => m[1]));
  const missing = [...keys].filter(k => !has(k));
  assert.deepEqual(missing, []);
});

test("every attribute, skill, condition and item type has a label", async () => {
  await import("./_stubs.mjs");
  const lang = JSON.parse(fs.readFileSync(path.resolve(root, "../lang/en.json"), "utf8"));
  const cfg = await import("../module/config.mjs");
  for (const k of Object.keys(cfg.ATTRIBUTES)) assert.ok(lang.TS.Attribute[k], k);
  for (const k of Object.keys(cfg.SKILLS)) assert.ok(lang.TS.Skill[k], k);
  for (const k of Object.keys(cfg.CONDITIONS)) assert.ok(lang.TS.Condition[k], k);
  for (const k of Object.keys(cfg.CONCEPTS)) assert.ok(lang.TS.Concept[k], k);
  const manifest = JSON.parse(fs.readFileSync(path.resolve(root, "../system.json"), "utf8"));
  for (const t of Object.keys(manifest.documentTypes.Item)) assert.ok(lang.TYPES.Item[t], t);
  for (const t of Object.keys(manifest.documentTypes.Actor)) assert.ok(lang.TYPES.Actor[t], t);
});
