import { TEMPLATES, HUMANITY_TYPES, SOCIAL_STATUS, CONCEPTS, HAZARDS, SPECS, AP_PER_ADVANCE, ATTRIBUTES, SKILLS } from "../config.mjs";
import { TSActorSheet, dieLabel } from "./base-actor-sheet.mjs";
import { creditCheck, rollCheck } from "../dice/rolls.mjs";
import { stepUp, attributeAdvanceCost, conceptAdvanceCost } from "../dice/math.mjs";
import { openCharacterCreator } from "../apps/character-creator.mjs";

const { DialogV2 } = foundry.applications.api;

export class CharacterSheet extends TSActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["character"],
    position: { width: 820, height: 880 },
    actions: {
      setStyle: CharacterSheet.#onSetStyle,
      creditCheck: CharacterSheet.#onCreditCheck,
      extendCredit: CharacterSheet.#onExtendCredit,
      awardAP: CharacterSheet.#onAwardAP,
      advanceSkill: CharacterSheet.#onAdvanceSkill,
      advanceAttribute: CharacterSheet.#onAdvanceAttribute,
      advanceConcept: CharacterSheet.#onAdvanceConcept,
      setRadiation: CharacterSheet.#onSetRadiation,
      setDependency: CharacterSheet.#onSetDependency,
      toggleHazard: CharacterSheet.#onToggleHazard,
      rideHull: CharacterSheet.#onRideHull,
      rollDrive: CharacterSheet.#onRollDrive,
      useStartingRep: CharacterSheet.#onUseStartingRep,
      openCreator: CharacterSheet.#onOpenCreator
    }
  };

  _getHeaderControls() {
    const controls = super._getHeaderControls();
    if (this.isEditable) controls.unshift({ icon: "fa-solid fa-user-plus", label: "TS.Create.OpenSheet", action: "openCreator" });
    return controls;
  }

  static #onOpenCreator() {
    return openCharacterCreator(this.actor);
  }

  static PARTS = {
    header: { template: `${TEMPLATES}/actor/character-header.hbs` },
    tabs: { template: `${TEMPLATES}/actor/tabs.hbs` },
    stats: { template: `${TEMPLATES}/actor/stats.hbs`, scrollable: [""] },
    kit: { template: `${TEMPLATES}/actor/kit.hbs`, scrollable: [""] },
    network: { template: `${TEMPLATES}/actor/network.hbs`, scrollable: [""] },
    background: { template: `${TEMPLATES}/actor/background.hbs`, scrollable: [""] }
  };

  static TABS = {
    primary: {
      tabs: [
        { id: "stats", icon: "fa-solid fa-dice-d10" },
        { id: "kit", icon: "fa-solid fa-gun" },
        { id: "network", icon: "fa-solid fa-network-wired" },
        { id: "background", icon: "fa-solid fa-id-card" }
      ],
      initial: "stats",
      labelPrefix: "TS.Tab"
    }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const sys = actor.system;
    const opts = (obj, prefix) => [{ key: "", label: "—" }, ...Object.keys(obj).map(k => ({ key: k, label: game.i18n.localize(`${prefix}.${k}`) }))];
    context.humanityOptions = opts(HUMANITY_TYPES, "TS.Humanity");
    context.statusOptions = opts(SOCIAL_STATUS, "TS.Status");
    context.conceptOptions = opts(CONCEPTS, "TS.Concept");
    context.styleBoxes = Array.from({ length: sys.style.max }, (_, i) => ({ n: i + 1, filled: i < sys.style.value }));
    context.creditBoxes = Array.from({ length: sys.cred.checksMax }, (_, i) => ({ n: i + 1, filled: i < sys.cred.checksUsed }));
    context.radiationBoxes = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, filled: i < sys.hazards.radiation }));
    context.dependencyBoxes = Array.from({ length: 10 }, (_, i) => ({ n: i + 1, filled: i < sys.addiction.dependency }));
    context.hazards = HAZARDS.map(h => ({ key: h, label: game.i18n.localize(`TS.Hazard.${h}`), active: sys.hazards[h] }));
    context.rep = { ...sys.rep, ratingDie: dieLabel(sys.rep.rating), renownLabel: game.i18n.localize(`TS.Renown.${sys.rep.renown}`) };
    context.cred = { ...sys.cred, die: dieLabel(sys.cred.value), startDie: dieLabel(sys.cred.start) };
    context.carried = actor.carried;
    context.overloaded = actor.carried > sys.carryCapacity;
    context.augmentLoad = actor.augmentLoad;
    context.overAugmented = actor.augmentLoad > sys.augmentLimit;
    context.datalinkDie = dieLabel(actor.datalinkDie);
    context.apPerAdvance = AP_PER_ADVANCE;

    const items = actor.items.contents.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const by = type => items.filter(i => i.type === type);
    const specAbbr = s => SPECS[s]?.abbr ?? "";
    context.talents = by("talent").map(i => ({ id: i.id, name: i.name, kind: game.i18n.localize(`TS.TalentKind.${i.system.kind}`), boost: i.system.boost }));
    context.conceptTalents = by("talent").filter(i => i.system.kind === "concept").length;
    context.augments = by("augment").map(i => ({
      id: i.id, name: i.name, kind: game.i18n.localize(`TS.AugmentKind.${i.system.kind}`), spec: specAbbr(i.system.spec),
      location: i.system.location ? game.i18n.localize(`TS.Location.${i.system.location}`) : "", effects: i.system.effects,
      shutdown: i.system.shutdown, load: i.system.load
    }));
    context.gear = by("gear").map(i => ({
      id: i.id, name: i.name, effects: i.system.effects, weight: i.system.weight, quantity: i.system.quantity,
      spec: specAbbr(i.system.spec), accuracy: i.system.accuracy ? dieLabel(i.system.accuracy) : "", broken: i.system.broken
    }));
    context.apps = by("app").map(i => ({ id: i.id, name: i.name, bpl: i.system.bpl, type: i.system.type, range: i.system.range, rt: i.system.rt, lt: i.system.lt }));
    context.contacts = by("contact").map(i => ({ id: i.id, name: i.name, role: i.system.role, rank: i.system.rank, favor: i.system.favor, debt: i.system.debt }));
    context.rides = ["drone", "vehicle"].map(key => ({ key, label: game.i18n.localize(`TS.Ride.${key}`), ...sys[key], mnvr: dieLabel(sys[key].maneuverability), ar: dieLabel(sys[key].armor), isVehicle: key === "vehicle" }));
    context.biographyHTML = await this._enrich(sys.biography);
    context.notesHTML = await this._enrich(sys.notes);
    return context;
  }

  /* -------------------------------------------- */

  static #onSetStyle(event, target) {
    if (!this.isEditable) return;
    let value = Number(target.dataset.value);
    if (value === this.actor.system.style.value) value -= 1;
    return this.actor.update({ "system.style.value": Math.max(0, value) });
  }

  static #onCreditCheck() {
    return creditCheck(this.actor);
  }

  /** Call in a favor or take a debt: step Cred up once for a check. */
  static #onExtendCredit() {
    const sys = this.actor.system;
    const next = stepUp(sys.cred.value);
    if (next === sys.cred.value) return;
    return this.actor.update({ "system.cred.value": next });
  }

  static #onAwardAP(event, target) {
    const n = Number(target.dataset.n ?? 1);
    return this.actor.update({ "system.ap.earned": Math.max(0, this.actor.system.ap.earned + n) });
  }

  async _spendAP(cost, update, what) {
    const sys = this.actor.system;
    if (sys.ap.value < cost) return ui.notifications.warn(game.i18n.format("TS.AP.NotEnough", { n: cost }));
    const ok = await DialogV2.confirm({
      window: { title: game.i18n.localize("TS.AP.Advance") }, classes: ["themed", "theme-light", "ts"],
      content: `<p>${game.i18n.format("TS.AP.Confirm", { what, n: cost })}</p>`
    });
    if (!ok) return;
    return this.actor.update({ ...update, "system.ap.spent": sys.ap.spent + cost });
  }

  static async #onAdvanceSkill(event, target) {
    const key = target.closest("[data-skill]").dataset.skill;
    const cur = this.actor.system.skills[key].value;
    const next = stepUp(cur);
    if (next === cur) return ui.notifications.warn(game.i18n.localize("TS.AP.AtMax"));
    return this._spendAP(AP_PER_ADVANCE, { [`system.skills.${key}.value`]: next }, `${game.i18n.localize(SKILLS[key].label)} D${next}`);
  }

  static async #onAdvanceAttribute(event, target) {
    const key = target.closest("[data-attribute]").dataset.attribute;
    const cur = this.actor.system.attributes[key].max;
    const cost = attributeAdvanceCost(cur);
    if (!cost) return ui.notifications.warn(game.i18n.localize("TS.AP.AtMax"));
    return this._spendAP(cost, { [`system.attributes.${key}.max`]: stepUp(cur) }, `${game.i18n.localize(ATTRIBUTES[key].label)} D${stepUp(cur)}`);
  }

  static async #onAdvanceConcept() {
    const have = this.actor.items.filter(i => i.type === "talent" && i.system.kind === "concept").length;
    const cost = conceptAdvanceCost(have + 1);
    const ok = await this._spendAP(cost, {}, game.i18n.localize("TS.AP.ConceptAbility"));
    if (ok) {
      const [item] = await this.actor.createEmbeddedDocuments("Item", [{ name: game.i18n.localize("TS.AP.ConceptAbility"), type: "talent", system: { kind: "concept" } }]);
      item?.sheet.render(true);
    }
  }

  static #onSetRadiation(event, target) {
    let v = Number(target.dataset.value);
    if (v === this.actor.system.hazards.radiation) v -= 1;
    return this.actor.update({ "system.hazards.radiation": Math.max(0, v) });
  }

  static #onSetDependency(event, target) {
    let v = Number(target.dataset.value);
    if (v === this.actor.system.addiction.dependency) v -= 1;
    return this.actor.update({ "system.addiction.dependency": Math.max(0, v) });
  }

  static #onToggleHazard(event, target) {
    const key = target.dataset.key;
    return this.actor.update({ [`system.hazards.${key}`]: !this.actor.system.hazards[key] });
  }

  static #onRideHull(event, target) {
    const ride = target.closest("[data-ride]").dataset.ride;
    const r = this.actor.system[ride];
    const delta = Number(target.dataset.delta);
    return this.actor.update({ [`system.${ride}.hull`]: Math.clamp(r.hull + delta, 0, r.hullMax || 99) });
  }

  static #onRollDrive(event, target) {
    const ride = target.closest("[data-ride]").dataset.ride;
    const { RollDialog } = game.terminalState.apps;
    return new RollDialog(this.actor, { skillKey: "drive", attributeKey: "maneuverability", ride, label: `${game.i18n.localize("TS.Skill.drive")}: ${this.actor.system[ride].name || game.i18n.localize(`TS.Ride.${ride}`)}` }).render(true);
  }

  static #onUseStartingRep() {
    const sys = this.actor.system;
    return this.actor.update({ "system.rep.value": sys.rep.suggested });
  }
}

export { rollCheck };
