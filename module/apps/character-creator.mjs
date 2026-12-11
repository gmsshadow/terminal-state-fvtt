/**
 * The guided character creator: walks through the rulebook's 13 creation steps and builds (or
 * rebuilds) a character. Rules maths lives in helpers/chargen.mjs.
 *
 * Book content (origins, names, professions, starting gear...) comes from content modules: any
 * active module whose manifest has flags["terminal-state"].chargen pointing at a JSON file. Items
 * named there are looked up in that module's compendium packs. Without such a module the creator
 * still works, with free text in place of the tables.
 */
import { TEMPLATES, SYSTEM_ID, ATTRIBUTES, SKILLS, HUMANITY_TYPES, SOCIAL_STATUS, CONCEPTS, RINGER_CASTES, CREATION } from "../config.mjs";
import * as CG from "../helpers/chargen.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

const loc = (k, data) => (data ? game.i18n.format(k, data) : game.i18n.localize(k));
const dieLabel = n => (n ? `D${n}` : "—");
const norm = s => String(s ?? "").toLowerCase().replace(/[™®]/g, "").replace(/\s+/g, " ").trim();
const asList = v => (v === undefined || v === null ? null : Array.isArray(v) ? v : [v]);

/* -------------------------------------------- */
/*  Content data                                */
/* -------------------------------------------- */

let DATA_CACHE = null;

/**
 * Load chargen data from active content modules, and index their Item and Actor packs.
 * @returns {Promise<{data: object|null, sources: string[], items: object[], vehicles: object[]}>}
 */
export async function loadCreationData({ force = false } = {}) {
  if (DATA_CACHE && !force) return DATA_CACHE;
  const mods = game.modules.filter(m => m.active && m.flags?.[SYSTEM_ID]?.chargen);
  let data = null;
  const sources = [];
  for (const mod of mods) {
    try {
      const res = await fetch(foundry.utils.getRoute(`modules/${mod.id}/${mod.flags[SYSTEM_ID].chargen}`));
      if (!res.ok) throw new Error(res.statusText);
      const json = await res.json();
      data = data ? foundry.utils.mergeObject(data, json, { inplace: false }) : json;
      sources.push(mod.id);
    } catch (err) {
      console.warn(`${SYSTEM_ID} | Could not load character creation data from ${mod.id}`, err);
    }
  }
  const items = [], vehicles = [];
  for (const pack of game.packs.filter(p => sources.includes(p.metadata.packageName))) {
    if (pack.documentName === "Item") {
      const index = await pack.getIndex({ fields: ["system.kind", "system.spec", "system.type", "system.bpl", "system.size", "system.category", "folder"] });
      for (const e of index) items.push({ uuid: e.uuid, name: e.name, type: e.type, system: e.system ?? {}, folder: pack.folders.get(e.folder)?.name ?? "" });
    } else if (pack.documentName === "Actor") {
      const index = await pack.getIndex({ fields: ["system.kind", "system.size"] });
      for (const e of index) if (e.type === "vehicle") vehicles.push({ uuid: e.uuid, name: e.name, system: e.system ?? {} });
    }
  }
  items.sort((a, b) => a.name.localeCompare(b.name));
  vehicles.sort((a, b) => a.name.localeCompare(b.name));
  DATA_CACHE = { data, sources, items, vehicles };
  return DATA_CACHE;
}

/** Does an index entry match a grant filter? "@profession" stands for the profession's app type. */
function matches(entry, f, ctx) {
  if (f.type && entry.type !== f.type) return false;
  const s = entry.system ?? {};
  const test = (want, have) => { const l = asList(want); return !l || l.map(norm).includes(norm(have)); };
  if (!test(f.size, s.size) || !test(f.category, s.category) || !test(f.spec, s.spec) || !test(f.kind, s.kind)) return false;
  if (f.folder && norm(entry.folder) !== norm(f.folder)) return false;
  if (f.bpl && !f.bpl.includes(Number(s.bpl))) return false;
  if (f.appType) {
    const types = asList(f.appType).map(t => (t === "@profession" ? ctx.appType : t));
    if (!types.map(norm).includes(norm(s.type))) return false;
  }
  if (f.nameIncludes && !asList(f.nameIncludes).some(n => norm(entry.name).includes(norm(n)))) return false;
  if (f.name && !asList(f.name).map(norm).includes(norm(entry.name))) return false;
  return true;
}

function findByName(list, name, type) {
  return list.find(e => norm(e.name) === norm(name) && (!type || e.type === type)) ?? null;
}

/* -------------------------------------------- */
/*  The app                                     */
/* -------------------------------------------- */

export class CharacterCreator extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this.actor = options.actor ?? null;
    this.build = CG.initialState();
    this.rolls = {};
    if (this.actor) this.build.name = this.actor.name;
  }

  static DEFAULT_OPTIONS = {
    tag: "form",
    classes: ["themed", "theme-light", "ts", "ts-create"],
    window: { title: "TS.Create.Title", icon: "fa-solid fa-user-plus", resizable: true },
    position: { width: 760, height: 760 },
    form: { handler: CharacterCreator.#onForm, submitOnChange: true, closeOnSubmit: false },
    actions: {
      goto: CharacterCreator.#onGoto,
      next: CharacterCreator.#onNext,
      prev: CharacterCreator.#onPrev,
      roll: CharacterCreator.#onRoll,
      attr: CharacterCreator.#onAttr,
      addContact: CharacterCreator.#onAddContact,
      removeContact: CharacterCreator.#onRemoveContact,
      finish: CharacterCreator.#onFinish
    }
  };

  static PARTS = { body: { template: `${TEMPLATES}/apps/character-creator.hbs`, scrollable: [".ts-create-step"] } };

  get title() {
    return this.actor ? `${loc("TS.Create.Title")}: ${this.actor.name}` : loc("TS.Create.Title");
  }

  /* ---------------- context ---------------- */

  get concept() {
    return this.content?.data?.concepts?.[this.build.concept] ?? null;
  }

  get profession() {
    return this.concept?.professions?.find(p => p.name === this.build.profession) ?? null;
  }

  async _prepareContext(options) {
    this.content ??= await loadCreationData();
    const { data } = this.content;
    const s = this.build;
    const step = CG.STEPS[s.step];
    const errors = CG.stepErrors(s.step, s, data).map(e => this.#errorText(e));
    const d = CG.derived(s, data);
    const opt = (obj, prefix) => Object.keys(obj).map(k => ({ key: k, label: loc(`${prefix}.${k}`) }));
    const skillOpts = (filter = () => true) => Object.keys(SKILLS).filter(filter).map(k => ({ key: k, label: loc(`TS.Skill.${k}`) }));
    const ctx = {
      s, data, hasData: Boolean(data), step, stepIndex: s.step, errors, derived: d,
      isFirst: s.step === 0, isLast: s.step === CG.STEPS.length - 1,
      steps: CG.STEPS.map((id, i) => ({ id, i, label: loc(`TS.Create.Step.${id}`), active: i === s.step, done: i < s.step, bad: CG.stepErrors(i, s, data).length > 0 && i < s.step })),
      rolls: this.rolls,
      humanityOptions: opt(HUMANITY_TYPES, "TS.Humanity"),
      statusOptions: opt(SOCIAL_STATUS, "TS.Status"),
      conceptOptions: opt(CONCEPTS, "TS.Concept"),
      casteOptions: opt(RINGER_CASTES, "TS.Create.Caste"),
      skillOptions: skillOpts(),
      actor: this.actor
    };
    const builders = { background: this.#ctxBackground, identity: this.#ctxIdentity, concept: this.#ctxConcept, attributes: this.#ctxAttributes, skills: this.#ctxSkills, augments: this.#ctxAugments, gear: this.#ctxGear, contacts: this.#ctxContacts, review: this.#ctxReview };
    await builders[step].call(this, ctx, skillOpts);
    return ctx;
  }

  #errorText(e) {
    const data = { ...(e.data ?? {}) };
    if (data.attribute) data.attribute = loc(`TS.Attribute.${data.attribute}`);
    if (data.skill) data.skill = loc(`TS.Skill.${data.skill}`);
    if (data.max) data.max = dieLabel(data.max);
    return loc(e.key, data);
  }

  #ctxBackground(ctx) {
    const s = this.build, data = this.content.data;
    ctx.humanityInfo = s.humanity ? loc(`TS.Create.HumanityInfo.${s.humanity}`) : "";
    ctx.statusInfo = s.status ? loc(`TS.Create.StatusInfo.${s.status}`) : "";
    ctx.statusChange = HUMANITY_TYPES[s.humanity]?.status ?? 0;
    ctx.canDowngrade = s.statusRoll !== null && s.status && (s.downgraded || CG.STATUS_ORDER.indexOf(CG.statusFromRoll(s.statusRoll, s.humanity)) > 0);
    ctx.casteInfo = s.caste ? loc("TS.Create.CasteInfo", {
      attribute: loc(`TS.Attribute.${RINGER_CASTES[s.caste].attribute}`), augment: RINGER_CASTES[s.caste].augment
    }) : "";
    ctx.neoOptions = data?.neoConversions ?? [];
    ctx.origins = (data?.origins ?? []).map(r => ({ roll: r.roll, options: r.options.map(o => ({ ...o, selected: o.name === s.origin })) }));
    ctx.crewOptions = (data?.crewThemes ?? []).map((c, i) => ({ key: String(i), label: `${c.roll}. ${c.name}`, bonus: c.bonus, selected: String(i) === s.crewTheme }));
    ctx.crew = s.crewTheme !== "" ? data?.crewThemes?.[Number(s.crewTheme)] : null;
  }

  #ctxIdentity(ctx) {
    const data = this.content.data;
    ctx.isFab = this.build.humanity === "fabricant";
    ctx.appearance = ["hair", "face", "clothes", "affectation"].map(k => ({ key: k, label: loc(`TS.Look.${k.charAt(0).toUpperCase() + k.slice(1)}`), value: this.build.appearance[k], list: data?.appearance?.[k] ?? [] }));
    ctx.chassisList = (data?.fabricantAppearance ?? []).map(f => f.name);
    ctx.ageHint = this.build.humanity ? loc(`TS.Create.AgeHint.${this.build.humanity}`) : "";
  }

  #ctxConcept(ctx) {
    const s = this.build;
    const c = this.concept;
    ctx.conceptInfo = s.concept ? loc("TS.Create.ConceptInfo", {
      key: loc(`TS.Attribute.${CONCEPTS[s.concept].key}`), rep: CONCEPTS[s.concept].rep, talent: CONCEPTS[s.concept].talent
    }) : "";
    ctx.professions = (c?.professions ?? []).map(p => ({
      ...p, selected: p.name === s.profession,
      requiredLabel: loc(`TS.Skill.${p.required}`)
    }));
    ctx.profession = this.profession;
    ctx.abilities = c?.abilities ?? [];
    ctx.suggest = { pride: c?.pride ?? [], problem: c?.problem ?? [], purpose: c?.purpose ?? [], relationships: c?.relationships ?? [] };
    ctx.relationships = s.relationships;
    ctx.bondOptions = [{ key: "", label: "—" }, { key: "ally", label: loc("TS.Rel.Ally") }, { key: "rival", label: loc("TS.Rel.Rival") }];
  }

  #ctxAttributes(ctx) {
    const s = this.build, data = this.content.data;
    const check = CG.checkAttributes(s);
    ctx.attrCheck = check;
    ctx.attributes = Object.keys(ATTRIBUTES).map(k => {
      const v = Number(s.attributes[k]);
      const max = CG.attributeMax(k, s.concept);
      return { key: k, label: loc(`TS.Attribute.${k}`), die: dieLabel(v), isKey: CONCEPTS[s.concept]?.key === k, canUp: v < max, canDown: v > 6 };
    });
    ctx.attrHint = loc("TS.Create.AttrHint", { n: check.budget });
    const life = CG.lifestyleCost(s, data);
    ctx.life = life;
    ctx.lifeTable = data?.lifestyle ?? null;
    ctx.lifeOver = life.cost > ctx.derived.rep;
    ctx.repBreakdown = loc("TS.Create.RepBreakdown", {
      status: SOCIAL_STATUS[s.status]?.rep ?? 0, concept: CONCEPTS[s.concept]?.rep ?? 0, humanity: HUMANITY_TYPES[s.humanity]?.rep ?? 0
    });
    ctx.credDie = dieLabel(ctx.derived.cred);
  }

  #ctxSkills(ctx, skillOpts) {
    const s = this.build, data = this.content.data;
    const check = CG.checkSkills(s, data);
    const base = CG.baseSkills(s);
    ctx.skillRows = Object.keys(SKILLS).map(k => ({
      key: k, label: loc(`TS.Skill.${k}`), base: dieLabel(base[k]), final: dieLabel(check.values[k]),
      changed: base[k] !== check.values[k], required: k === s.requiredSkill,
      suggested: this.profession?.skills?.includes(k) ?? false,
      attribute: SKILLS[k].attribute === "maneuverability" ? "—" : loc(`TS.Attribute.${SKILLS[k].attribute}`)
    }));
    ctx.isCitizen = s.status === "citizen";
    ctx.isRinger = s.humanity === "ringer";
    ctx.isFab = s.humanity === "fabricant";
    ctx.isNeo = s.humanity === "neo";
    ctx.techSkills = skillOpts(k => SKILLS[k].attribute === "tech");
    const casteAttr = RINGER_CASTES[s.caste]?.attribute;
    ctx.casteSkills = skillOpts(k => SKILLS[k].attribute === casteAttr);
    ctx.fabSkills = skillOpts(k => base[k] >= 8 || check.steps.some(x => x.skill === k && x.steps > 0));
    ctx.crewSkill = CG.crewSkill(s, data) ? loc(`TS.Skill.${CG.crewSkill(s, data)}`) : "";
    ctx.requiredLabel = s.requiredSkill ? loc(`TS.Skill.${s.requiredSkill}`) : "—";
    ctx.talents = [
      { kind: loc("TS.TalentKind.concept"), name: CONCEPTS[s.concept]?.talent ?? "—", extra: s.ability },
      { kind: loc("TS.TalentKind.professional"), name: this.profession?.talent ?? "—" }
    ];
    ctx.generalTalents = this.content.items.filter(e => e.type === "talent" && e.system.kind === "general");
  }

  #ctxAugments(ctx) {
    const s = this.build;
    const items = this.content.items;
    const pkg = CG.AUGMENT_PACKAGES[s.augmentPackage] ?? CG.AUGMENT_PACKAGES.consumer2;
    const list = f => items.filter(e => matches(e, { type: "augment", ...f }, {}));
    ctx.packages = Object.keys(CG.AUGMENT_PACKAGES).map(k => ({ key: k, label: loc(`TS.Create.Package.${k}`), selected: k === s.augmentPackage }));
    ctx.packageSlots = Array.from({ length: pkg.count }, (_, i) => ({ i, value: s.augmentPicks[i] ?? "" }));
    ctx.packageList = list({ kind: pkg.kind, ...(pkg.spec ? { spec: pkg.spec } : {}) });
    ctx.isFab = s.humanity === "fabricant";
    ctx.fabList = list({ kind: "cybernetic", spec: "consumer" });
    ctx.casteAugment = s.humanity === "ringer" ? RINGER_CASTES[s.caste]?.augment ?? "" : "";
    ctx.crewAugment = this.#crew()?.grants?.some(g => g.pick?.type === "augment");
    ctx.crewList = list({ kind: "cybernetic" });
    ctx.suggested = this.profession?.augments ?? [];
    ctx.hasItems = items.length > 0;
    ctx.augmentLimit = ctx.derived.augmentLimit;
  }

  #crew() {
    const s = this.build;
    return s.crewTheme !== "" ? this.content.data?.crewThemes?.[Number(s.crewTheme)] ?? null : null;
  }

  /** Describe each grant of a gear option for the form: fixed items, pick lists, notes. */
  #grantRows(grants, path, picks) {
    const ctx = { appType: this.profession?.appType ?? "" };
    return (grants ?? []).map((g, gi) => {
      if (g.item) return { kind: "item", label: g.item, found: Boolean(findByName(this.content.items, g.item)), quantity: g.quantity };
      if (g.note) return { kind: "note", label: g.note };
      if (g.all) {
        const found = this.content.items.filter(e => matches(e, g.all, ctx));
        return { kind: "all", label: found.map(e => e.name).join(", ") || "—" };
      }
      if (g.pick) {
        const list = this.content.items.filter(e => matches(e, g.pick, ctx));
        return { kind: "pick", list, quantity: g.pick.quantity, note: g.pick.note, slots: Array.from({ length: g.count ?? 1 }, (_, n) => ({ name: `${path}.${gi}.${n}`, value: picks?.[gi]?.[n] ?? "" })) };
      }
      if (g.vehicle) {
        const list = this.content.vehicles.filter(e => matches({ ...e, type: "vehicle" }, { kind: g.vehicle.kind, size: g.vehicle.size, name: g.vehicle.name }, ctx));
        if (list.length === 1) return { kind: "item", label: list[0].name, found: true };
        return { kind: "pick", list, slots: [{ name: `${path}.${gi}.0`, value: picks?.[gi]?.[0] ?? "" }] };
      }
      return { kind: "note", label: "?" };
    });
  }

  #ctxGear(ctx) {
    const s = this.build;
    const rows = this.concept?.gear ?? [];
    ctx.gearRows = rows.map((options, r) => {
      const chosen = Number(s.gear[r]?.option ?? 0);
      return {
        r, single: options.length === 1,
        options: options.map((o, oi) => ({ oi, label: o.label, checked: oi === chosen })),
        grants: this.#grantRows(options[chosen]?.grants, `gear.${r}.picks`, s.gear[r]?.picks)
      };
    });
    const crew = this.#crew();
    ctx.crew = crew;
    ctx.crewGrants = crew ? this.#grantRows(crew.grants.filter(g => g.pick?.type !== "augment"), "crewGear", s.crewGear) : [];
  }

  #ctxContacts(ctx) {
    const check = CG.checkContacts(this.build, this.content.data);
    ctx.contactCheck = check;
    ctx.contacts = this.build.contacts.map((c, i) => ({ ...c, i }));
  }

  async #ctxReview(ctx) {
    const s = this.build, data = this.content.data;
    ctx.allErrors = CG.allErrors(s, data).map(e => ({ step: loc(`TS.Create.Step.${CG.STEPS[e.step]}`), stepIndex: e.step, text: this.#errorText(e) }));
    const sys = CG.actorSystem(s, data);
    ctx.review = {
      attributes: Object.entries(sys.attributes).map(([k, a]) => ({ label: loc(`TS.Attribute.${k}`), die: dieLabel(a.max) })),
      skills: Object.entries(sys.skills).filter(([, v]) => v.value > 6).map(([k, v]) => `${loc(`TS.Skill.${k}`)} ${dieLabel(v.value)}`).join(", "),
      items: (await this.#buildItems({ preview: true })).map(i => i.name)
    };
    ctx.notes = CG.backgroundNotes(s, data).map(k => loc(k));
  }

  /* ---------------- rendering ---------------- */

  async _preRender(context, options) {
    await super._preRender(context, options);
    const active = this.element?.contains(document.activeElement) ? document.activeElement : null;
    this._focusName = active?.name || null;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    if (this._focusName) {
      const el = this.element.querySelector(`[name="${CSS.escape(this._focusName)}"]`);
      el?.focus();
    }
  }

  /* ---------------- form ---------------- */

  static async #onForm(event, form, formData) {
    const s = this.build;
    const flat = formData.object;
    const before = { humanity: s.humanity, concept: s.concept, profession: s.profession, origin: s.origin, crewTheme: s.crewTheme, augmentPackage: s.augmentPackage };
    for (const [k, v] of Object.entries(flat)) foundry.utils.setProperty(s, k, v);
    s.downgraded = Boolean(flat.downgraded ?? s.downgraded);
    for (const k of Object.keys(ATTRIBUTES)) s.attributes[k] = Number(s.attributes[k]);
    if (s.humanity !== before.humanity) {
      s.status = CG.statusFromRoll(s.statusRoll, s.humanity, s.downgraded);
      if (s.humanity !== "ringer") s.caste = "";
    } else if (s.statusRoll !== null) {
      s.status = CG.statusFromRoll(s.statusRoll, s.humanity, s.downgraded);
    }
    if (s.origin !== before.origin) {
      const o = (this.content.data?.origins ?? []).flatMap(r => r.options).find(x => x.name === s.origin);
      if (o) s.corpAuthority = o.authority;
    }
    if (s.concept !== before.concept) {
      s.profession = ""; s.professionName = ""; s.requiredSkill = ""; s.ability = ""; s.gear = {};
    }
    if (s.profession !== before.profession) {
      const p = this.profession;
      if (p) { s.professionName = p.name; s.requiredSkill = p.required; }
    }
    if (s.augmentPackage !== before.augmentPackage) s.augmentPicks = ["", ""];
    if (s.crewTheme !== before.crewTheme) { s.crewGear = {}; s.crewAugment = ""; }
    this.render();
  }

  /* ---------------- actions ---------------- */

  static #onGoto(event, target) {
    this.build.step = Number(target.dataset.step);
    this.#enterStep();
    this.render();
  }

  static #onNext() {
    const errors = CG.stepErrors(this.build.step, this.build, this.content?.data);
    if (errors.length) return ui.notifications.warn(this.#errorText(errors[0]));
    this.build.step = Math.min(CG.STEPS.length - 1, this.build.step + 1);
    this.#enterStep();
    this.render();
  }

  static #onPrev() {
    this.build.step = Math.max(0, this.build.step - 1);
    this.render();
  }

  /** Set up defaults a step needs the first time it is shown. */
  #enterStep() {
    const s = this.build;
    if (CG.STEPS[s.step] === "concept" && !s.relationships.length) {
      const others = game.actors.filter(a => a.type === "character" && a !== this.actor).map(a => a.name);
      s.relationships = (others.length ? others : ["", "", ""]).slice(0, 5).map(pc => ({ pc, relationship: "", bond: "" }));
    }
  }

  static #onAttr(event, target) {
    const k = target.dataset.key;
    const delta = Number(target.dataset.delta);
    const v = Number(this.build.attributes[k]) + delta * 2;
    if (v < 6 || v > CG.attributeMax(k, this.build.concept)) return;
    this.build.attributes[k] = v;
    this.render();
  }

  static #onAddContact() {
    this.build.contacts.push({ name: "", role: "", rank: 1 });
    this.render();
  }

  static #onRemoveContact(event, target) {
    this.build.contacts.splice(Number(target.dataset.index), 1);
    this.render();
  }

  async #roll(formula, flavor, { chat = false } = {}) {
    const roll = await new Roll(formula).evaluate();
    if (chat) await roll.toMessage({ flavor: `${loc("TS.Create.Title")}: ${flavor}`, speaker: ChatMessage.getSpeaker({ actor: this.actor }) });
    return roll;
  }

  static async #onRoll(event, target) {
    const s = this.build, data = this.content?.data;
    const what = target.dataset.roll;
    const label = target.dataset.label ?? what;
    const pickFrom = async (list, die = `1d${list.length}`) => list[(await this.#roll(die, label)).total - 1];
    switch (what) {
      case "humanity": {
        const r = await this.#roll(CREATION.humanityDie, label);
        s.humanity = CG.lookupRoll(HUMANITY_TYPES, r.total);
        this.rolls.humanity = r.total;
        if (s.humanity !== "ringer") s.caste = "";
        if (s.statusRoll !== null) s.status = CG.statusFromRoll(s.statusRoll, s.humanity, s.downgraded);
        break;
      }
      case "caste": {
        const r = await this.#roll(CREATION.casteDie, label);
        s.caste = CG.lookupRoll(RINGER_CASTES, r.total);
        this.rolls.caste = r.total;
        break;
      }
      case "neo": {
        const list = data?.neoConversions ?? [];
        const r = await this.#roll("1d6", label);
        s.neoConversion = list.find(o => CG.inRollText(o.roll, r.total))?.name ?? "";
        break;
      }
      case "status": {
        if (s.statusRoll !== null) return;
        if (!s.humanity) return ui.notifications.warn(loc("TS.Create.Err.Humanity"));
        const r = await this.#roll(CREATION.statusDie, loc("TS.SocialStatus"), { chat: true });
        s.statusRoll = r.total;
        s.downgraded = false;
        s.status = CG.statusFromRoll(r.total, s.humanity);
        break;
      }
      case "origin": {
        const rows = data?.origins ?? [];
        const a = (await this.#roll("1d6", label)).total, b = (await this.#roll("1d6", label)).total;
        const n = a * 10 + b;
        const row = rows.find(x => CG.inRollText(x.roll, n));
        this.rolls.origin = n;
        if (row) {
          const o = row.options[row.options.length > 1 ? (await this.#roll(`1d${row.options.length}`, label)).total - 1 : 0];
          s.origin = o.name; s.corpAuthority = o.authority;
        }
        break;
      }
      case "crew": {
        const r = await this.#roll("1d12", label);
        const i = (data?.crewThemes ?? []).findIndex(c => CG.inRollText(c.roll, r.total));
        if (i >= 0) { s.crewTheme = String(i); s.crewGear = {}; }
        break;
      }
      case "name": {
        const col = data?.names?.[s.humanity] ? s.humanity : "general";
        const useGeneral = target.dataset.column === "general";
        const r = await this.#roll("2d10", label);
        const n = data?.names?.[useGeneral ? "general" : col]?.[String(r.total)];
        if (n) s.name = n;
        break;
      }
      case "age": {
        const h = HUMANITY_TYPES[s.humanity];
        if (!h) return ui.notifications.warn(loc("TS.Create.Err.Humanity"));
        if (s.humanity === "neo") {
          const a = (await this.#roll("1d10", label)).total % 10, b = (await this.#roll("1d10", label)).total % 10;
          const r = CG.neoAge(a, b);
          s.age = String(r.age); s.apparentAge = String(r.apparent);
        } else {
          s.age = String(h.ageBase + (await this.#roll(h.ageRoll, label)).total);
          s.apparentAge = "";
        }
        break;
      }
      case "hair": case "face": case "clothes": case "affectation": {
        const list = data?.appearance?.[what] ?? [];
        if (list.length) s.appearance[what] = await pickFrom(list, "1d10");
        break;
      }
      case "chassis": {
        const list = data?.fabricantAppearance ?? [];
        if (list.length) {
          const f = await pickFrom(list, "1d12");
          s.appearance.chassis = `${f.name} (${f.chassis})`;
        }
        break;
      }
      case "concept": {
        const r = await this.#roll(CREATION.conceptDice, label);
        const k = CG.lookupRoll(CONCEPTS, r.total);
        if (k !== s.concept) { s.concept = k; s.profession = ""; s.professionName = ""; s.requiredSkill = ""; s.ability = ""; s.gear = {}; }
        this.rolls.concept = r.total;
        break;
      }
    }
    this.render();
  }

  /* ---------------- building the character ---------------- */

  async #itemData(entry, overrides = {}) {
    const doc = await fromUuid(entry.uuid);
    if (!doc) return null;
    const data = game.items.fromCompendium(doc);
    delete data._id;
    return foundry.utils.mergeObject(data, overrides);
  }

  async #quantity(q) {
    if (q === undefined || q === null || q === "") return 1;
    if (typeof q === "number") return q;
    return Math.max(1, (await new Roll(String(q)).evaluate()).total);
  }

  /**
   * Resolve one gear grant into item data (and vehicle blocks).
   * @returns {Promise<object[]>}
   */
  async #grantItems(g, picks, out, { preview }) {
    const items = this.content.items;
    const ctx = { appType: this.profession?.appType ?? "" };
    const named = async (entry, quantity) => {
      const n = preview ? 1 : await this.#quantity(quantity);
      if (preview) return { name: entry.name + (quantity ? ` (${quantity})` : "") };
      const data = await this.#itemData(entry);
      if (!data) return null;
      if (n > 1) {
        if (data.type === "gear") data.system.quantity = n;
        else data.name = `${data.name} (×${n})`;
      }
      return data;
    };
    const note = (name, n = "") => ({ name: `${name}${n}`, type: "gear", system: { description: "", quantity: 1 } });
    if (g.note) return [note(g.note)];
    if (g.item) {
      const e = findByName(items, g.item);
      return [e ? await named(e, g.quantity) : note(g.item)];
    }
    if (g.all) {
      return Promise.all(items.filter(e => matches(e, g.all, ctx)).map(e => (preview ? { name: e.name } : this.#itemData(e))));
    }
    if (g.pick) {
      const res = [];
      for (const uuid of Object.values(picks ?? {})) {
        const e = items.find(x => x.uuid === uuid);
        if (!e) continue;
        const data = await named(e, g.pick.quantity);
        if (data && g.pick.note) data.name = `${data.name} (${g.pick.note})`;
        res.push(data);
      }
      return res;
    }
    if (g.vehicle) {
      const list = this.content.vehicles.filter(e => matches({ ...e, type: "vehicle" }, { kind: g.vehicle.kind, size: g.vehicle.size, name: g.vehicle.name }, ctx));
      const uuid = list.length === 1 ? list[0].uuid : Object.values(picks ?? {})[0];
      const e = list.find(x => x.uuid === uuid);
      if (!e) return [];
      if (preview) return [{ name: e.name }];
      const actor = await fromUuid(e.uuid);
      if (actor) {
        const v = actor.system;
        out[v.kind === "drone" ? "drone" : "vehicle"] = {
          name: actor.name, type: v.type, maneuverability: v.maneuverability, hull: v.hull.value, hullMax: v.hull.max,
          armor: v.armor, ssp: v.ssp, speed: v.speed, range: v.range, fuel: v.fuel, size: v.size, cc: v.cc,
          cargo: v.cargo, upgrades: v.upgrades, wrecked: false, skill: "drive"
        };
      }
      return [];
    }
    return [];
  }

  /** Every embedded item the new character gets. */
  async #buildItems({ preview = false, vehicles = {} } = {}) {
    const s = this.build, items = this.content.items;
    const out = [];
    const byName = async (name, type, fallback) => {
      const e = findByName(items, name, type);
      if (e) return preview ? { name: e.name } : this.#itemData(e);
      return { name, type, system: fallback ?? {} };
    };
    const byUuid = async uuid => {
      const e = items.find(x => x.uuid === uuid);
      return e ? (preview ? { name: e.name } : this.#itemData(e)) : null;
    };
    // Talents.
    const concept = CONCEPTS[s.concept];
    if (concept) out.push(await byName(concept.talent, "talent", { kind: "concept", concept: s.concept }));
    const prof = this.profession;
    if (prof?.talent) out.push(await byName(prof.talent, "talent", { kind: "professional" }));
    if (s.humanity === "neo" && s.generalTalent) out.push(await byUuid(s.generalTalent));
    // Gear first, so a granted datalink replaces the default one.
    const gearItems = [];
    (this.concept?.gear ?? []).forEach((options, r) => {
      const opt = options[Number(s.gear[r]?.option ?? 0)];
      for (const [gi, g] of (opt?.grants ?? []).entries()) gearItems.push(this.#grantItems(g, s.gear[r]?.picks?.[gi], vehicles, { preview }));
    });
    const crew = this.#crew();
    if (crew) {
      for (const [gi, g] of crew.grants.filter(x => x.pick?.type !== "augment").entries()) gearItems.push(this.#grantItems(g, s.crewGear?.[gi], vehicles, { preview }));
    }
    const gear = (await Promise.all(gearItems)).flat().filter(Boolean);
    // Augments.
    const hasDatalink = gear.some(i => /datalink/i.test(i.name));
    if (!hasDatalink) out.push(await byName("Datalink (Consumer)", "augment", { kind: "datalink", spec: "consumer" }));
    const pkg = CG.AUGMENT_PACKAGES[s.augmentPackage] ?? CG.AUGMENT_PACKAGES.consumer2;
    for (const uuid of s.augmentPicks.slice(0, pkg.count)) if (uuid) out.push(await byUuid(uuid));
    if (s.humanity === "fabricant" && s.fabAugment) out.push(await byUuid(s.fabAugment));
    if (s.humanity === "ringer" && RINGER_CASTES[s.caste]) out.push(await byName(RINGER_CASTES[s.caste].augment, "augment", { kind: "biomorphic" }));
    if (crew?.grants?.some(g => g.pick?.type === "augment") && s.crewAugment) out.push(await byUuid(s.crewAugment));
    out.push(...gear);
    // Contacts.
    for (const c of s.contacts) {
      if (!c.name?.trim()) continue;
      out.push({ name: c.name.trim(), type: "contact", system: { role: c.role ?? "", rank: Math.max(1, Math.min(CREATION.contactRankMax, Number(c.rank) || 1)) } });
    }
    return out.filter(Boolean);
  }

  static async #onFinish() {
    const s = this.build, data = this.content?.data;
    const errors = CG.allErrors(s, data);
    if (errors.length) {
      const ok = await DialogV2.confirm({
        window: { title: "TS.Create.Title" }, classes: ["themed", "theme-light", "ts"],
        content: `<p>${loc("TS.Create.FinishWithErrors", { n: errors.length })}</p>`
      });
      if (!ok) return;
    }
    if (this.actor) {
      const ok = await DialogV2.confirm({
        window: { title: "TS.Create.Title" }, classes: ["themed", "theme-light", "ts"],
        content: `<p>${loc("TS.Create.Overwrite", { name: this.actor.name })}</p>`
      });
      if (!ok) return;
    }
    const vehicles = {};
    const items = await this.#buildItems({ vehicles });
    const system = { ...CG.actorSystem(s, data), ...vehicles };
    const notes = CG.backgroundNotes(s, data).map(k => `<li>${loc(k)}</li>`);
    if (s.neoConversion) notes.unshift(`<li>${loc("TS.Create.NeoConversion")}: ${foundry.utils.escapeHTML(s.neoConversion)}</li>`);
    const crew = this.#crew();
    if (crew) notes.push(`<li>${loc("TS.CrewTheme")}: ${foundry.utils.escapeHTML(crew.name)} (${foundry.utils.escapeHTML(crew.bonus)})</li>`);
    if (notes.length) system.notes = `<ul>${notes.join("")}</ul>${this.actor?.system.notes ?? ""}`;
    const name = s.name.trim() || loc("TS.Create.Unnamed");
    let actor = this.actor;
    if (actor) {
      await actor.update({ name, system });
      await actor.createEmbeddedDocuments("Item", items);
    } else {
      actor = await Actor.implementation.create({ name, type: "character", system, items });
    }
    if (!actor) return;
    ui.notifications.info(loc("TS.Create.Done", { name: actor.name }));
    await this.close();
    actor.sheet.render(true);
  }
}

/** Open the creator, for a new character or to rebuild an existing one. */
export function openCharacterCreator(actor = null) {
  if (!actor && !game.user.can("ACTOR_CREATE")) return ui.notifications.warn(loc("TS.Create.NoPermission"));
  return new CharacterCreator({ actor }).render(true);
}

