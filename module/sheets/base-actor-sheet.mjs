import { ATTRIBUTES, SKILLS, CONDITIONS, SPECS } from "../config.mjs";
import { RollDialog } from "../apps/roll-dialog.mjs";
import { rollArmor, rollCritical } from "../dice/rolls.mjs";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

export const dieLabel = v => (v ? `D${v}` : "—");
export const dieOptions = (withNone = true) => [...(withNone ? [0] : []), 6, 8, 10, 12].map(v => ({ value: v, label: dieLabel(v) }));

/**
 * Shared behaviour for characters and NPCs: attributes, skills, tracks, conditions and item rows.
 */
export class TSActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  _editMode = false;

  static DEFAULT_OPTIONS = {
    classes: ["themed", "theme-light", "ts", "sheet", "actor"],
    form: { submitOnChange: true },
    window: { resizable: true },
    actions: {
      toggleEdit: TSActorSheet.#onToggleEdit,
      rollSkill: TSActorSheet.#onRollSkill,
      rollAttribute: TSActorSheet.#onRollAttribute,
      rollWeapon: TSActorSheet.#onRollWeapon,
      rollArmor: TSActorSheet.#onRollArmor,
      rollCrit: TSActorSheet.#onRollCrit,
      setTrack: TSActorSheet.#onSetTrack,
      toggleCondition: TSActorSheet.#onToggleCondition,
      itemEdit: TSActorSheet.#onItemEdit,
      itemDelete: TSActorSheet.#onItemDelete,
      itemUse: TSActorSheet.#onItemUse,
      itemCreate: TSActorSheet.#onItemCreate,
      itemToggle: TSActorSheet.#onItemToggle,
      itemReliability: TSActorSheet.#onItemReliability,
      itemAmmo: TSActorSheet.#onItemAmmo
    }
  };

  get isEditMode() {
    return this._editMode && this.isEditable;
  }

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = this.actor;
    const sys = actor.system;
    Object.assign(context, {
      actor, system: sys, source: sys._source, editable: this.isEditable, editMode: this.isEditMode,
      owner: actor.isOwner, isGM: game.user.isGM, dieOptions: dieOptions(true), attributeDieOptions: dieOptions(false),
      tabs: this.constructor.TABS?.primary ? this._prepareTabs("primary") : {}
    });

    context.attributes = Object.entries(ATTRIBUTES).map(([key, a]) => {
      const st = sys.attributes[key];
      const cond = a.condition;
      return {
        key, label: game.i18n.localize(a.label), max: st.max, value: st.value, die: dieLabel(st.value), maxDie: dieLabel(st.max),
        stepped: st.value !== st.max,
        condition: { key: cond, label: game.i18n.localize(`TS.Condition.${cond}`), active: Boolean(sys.conditions[cond]) },
        skills: Object.entries(SKILLS).filter(([, s]) => s.attribute === key).map(([k, s]) => this._skillRow(k, s))
      };
    });
    for (const a of context.attributes) a.shownSkills = a.skills;
    context.advance = this.isEditMode && actor.type === "character";
    context.drive = this._skillRow("drive", SKILLS.drive);
    context.tracks = ["health", "resolve", "firewall"].map(key => {
      const t = sys[key];
      return {
        key, label: game.i18n.localize(`TS.Track.${key}`), harm: game.i18n.localize(`TS.Harm.${key}`),
        value: t.value, max: t.max, damage: t.damage, bonus: t.bonus, broken: t.broken,
        boxes: Array.from({ length: Math.min(12, t.max) }, (_, i) => ({ n: i + 1, filled: i < t.value }))
      };
    });
    context.conditions = Object.keys(CONDITIONS).map(k => ({ key: k, label: game.i18n.localize(`TS.Condition.${k}`), active: Boolean(sys.conditions[k]) }));

    const items = actor.items.contents.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    const by = type => items.filter(i => i.type === type);
    const specAbbr = s => SPECS[s]?.abbr ?? "";
    context.weapons = by("weapon").map(i => ({
      id: i.id, name: i.name, img: i.img, category: i.system.category, type: i.system.type,
      skill: game.i18n.localize(SKILLS[i.system.skill]?.label ?? ""), damage: i.system.damage, ct: i.system.critThreshold,
      accuracy: dieLabel(i.system.accuracy), accuracyMax: dieLabel(i.system.accuracyMax), ammo: i.system.ammo ? dieLabel(i.system.ammo) : "",
      reloads: i.system.reloads.max ? `${i.system.reloads.value}/${i.system.reloads.max}` : "", range: i.system.range,
      spec: specAbbr(i.system.spec), broken: i.system.broken, equipped: i.system.equipped
    }));
    context.armor = by("armor").map(i => ({ id: i.id, name: i.name, rating: dieLabel(i.system.rating), spec: specAbbr(i.system.spec), equipped: i.system.equipped, broken: i.system.broken, shield: i.system.shield }));
    context.injuries = by("injury").map(i => ({ id: i.id, name: i.name, kind: i.system.kind, effect: i.system.effect, lethal: i.system.lethal, timeLimit: i.system.timeLimit, location: i.system.location }));
    return context;
  }

  _skillRow(key, s) {
    const value = this.actor.system.skills[key]?.value ?? 0;
    return { key, label: game.i18n.localize(s.label), value, die: dieLabel(value) };
  }

  async _preparePartContext(partId, context, options) {
    const ctx = await super._preparePartContext(partId, context, options);
    if (context.tabs?.[partId]) ctx.tab = context.tabs[partId];
    return ctx;
  }

  async _enrich(html) {
    return TextEditor.enrichHTML(html ?? "", { secrets: this.actor.isOwner, relativeTo: this.actor });
  }

  async _onRender(context, options) {
    await super._onRender?.(context, options);
    this.element.classList.toggle("edit-mode", this.isEditMode);
  }

  /* -------------------------------------------- */
  /*  Actions                                     */
  /* -------------------------------------------- */

  static #onToggleEdit() {
    this._editMode = !this._editMode;
    this.render();
  }

  static #onRollSkill(event, target) {
    const key = target.dataset.key;
    return new RollDialog(this.actor, { skillKey: key, ride: target.dataset.ride }).render(true);
  }

  static #onRollAttribute(event, target) {
    return new RollDialog(this.actor, { attributeKey: target.dataset.key, skillKey: "" }).render(true);
  }

  static itemFrom(sheet, target) {
    return sheet.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId);
  }

  static #onRollWeapon(event, target) {
    const item = TSActorSheet.itemFrom(this, target);
    if (item) return new RollDialog(this.actor, { weaponId: item.id, skillKey: item.system.skill }).render(true);
  }

  static async #onRollArmor(event, target) {
    const item = TSActorSheet.itemFrom(this, target);
    const damage = await DialogV2.prompt({
      window: { title: item?.name ?? game.i18n.localize("TS.Armor.Label") },
      classes: ["themed", "theme-light", "ts"],
      content: `<div class="form-group"><label>${game.i18n.localize("TS.Armor.Incoming")}</label><input type="number" name="n" value="1" min="0"></div>`,
      ok: { callback: (e, b) => Number(b.form.elements.n.value) || 0 },
      rejectClose: false
    });
    if (damage) await rollArmor({ actor: this.actor, armor: item ?? null, rating: item ? 0 : this.actor.system.armor, damage });
  }

  static #onRollCrit(event, target) {
    return rollCritical(this.actor, target.dataset.kind || "physical");
  }

  /** Click a box: set the track's current value to it (click the current top box to lower by one). */
  static #onSetTrack(event, target) {
    if (!this.isEditable) return;
    const key = target.closest("[data-track]").dataset.track;
    const t = this.actor.system[key];
    let value = Number(target.dataset.value);
    if (value === t.value) value -= 1;
    return this.actor.update({ [`system.${key}.damage`]: Math.max(0, t.max - value) });
  }

  static #onToggleCondition(event, target) {
    const key = target.dataset.key;
    return this.actor.update({ [`system.conditions.${key}`]: !this.actor.system.conditions[key] });
  }

  static #onItemEdit(event, target) {
    TSActorSheet.itemFrom(this, target)?.sheet.render(true);
  }

  static async #onItemDelete(event, target) {
    const item = TSActorSheet.itemFrom(this, target);
    return item?.deleteDialog?.() ?? item?.delete();
  }

  static #onItemUse(event, target) {
    return TSActorSheet.itemFrom(this, target)?.use();
  }

  static #onItemToggle(event, target) {
    const item = TSActorSheet.itemFrom(this, target);
    return item?.update({ "system.equipped": !item.system.equipped });
  }

  static #onItemReliability(event, target) {
    return TSActorSheet.itemFrom(this, target)?.rollReliability();
  }

  static #onItemAmmo(event, target) {
    return TSActorSheet.itemFrom(this, target)?.rollAmmo();
  }

  static async #onItemCreate(event, target) {
    const type = target.dataset.type;
    const system = target.dataset.category ? { category: target.dataset.category, skill: target.dataset.category === "melee" ? "melee" : "shoot" } : {};
    const name = game.i18n.format("TS.NewItem", { type: game.i18n.localize(`TYPES.Item.${type}`) });
    const [item] = await this.actor.createEmbeddedDocuments("Item", [{ name, type, system }]);
    item?.sheet.render(true);
  }
}
