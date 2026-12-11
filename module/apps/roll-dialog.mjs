/**
 * The skill roll dialog: skill and attribute, difficulty, extra steps, gear accuracy dice, datalink
 * die, Style to spend and help. Shows the dice before rolling.
 */
import { TEMPLATES, ATTRIBUTES, SKILLS, DIFFICULTY, STYLE_SPEND_MAX } from "../config.mjs";
import { buildDice, rollSkill } from "../dice/rolls.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class RollDialog extends HandlebarsApplicationMixin(ApplicationV2) {
  /**
   * @param {Actor} actor
   * @param {object} opts { skillKey, attributeKey, weaponId, appId, label, passive, ride }
   */
  constructor(actor, opts = {}, options = {}) {
    super(options);
    this.actor = actor;
    const weapon = opts.weaponId ? actor.items.get(opts.weaponId) : null;
    const skillKey = opts.skillKey ?? weapon?.system.skill ?? "";
    this.draft = {
      skillKey,
      attributeKey: opts.attributeKey ?? SKILLS[skillKey]?.attribute ?? "body",
      weaponId: opts.weaponId ?? "",
      appId: opts.appId ?? "",
      gear: new Set(),
      difficulty: 0,
      modifier: 0,
      style: 0,
      help: 0,
      datalink: false,
      ride: opts.ride ?? "vehicle",
      passive: Boolean(opts.passive),
      label: opts.label ?? null
    };
  }

  static DEFAULT_OPTIONS = {
    id: "ts-roll-{id}",
    tag: "form",
    classes: ["themed", "theme-light", "ts", "ts-roll-dialog"],
    window: { icon: "fa-solid fa-dice-d10", resizable: true },
    position: { width: 440, height: "auto" },
    form: { handler: RollDialog.#onSubmit, submitOnChange: false, closeOnSubmit: true }
  };

  static PARTS = {
    form: { template: `${TEMPLATES}/apps/roll-dialog.hbs`, scrollable: [".sources"] }
  };

  get title() {
    return game.i18n.format("TS.Roll.DialogTitle", { name: this.actor.name });
  }

  get weapon() {
    return this.draft.weaponId ? this.actor.items.get(this.draft.weaponId) : null;
  }

  /** Gear with an accuracy die (not the chosen weapon). */
  _gear() {
    return this.actor.items.filter(i => ["gear", "weapon"].includes(i.type) && i.system.accuracy && i.id !== this.draft.weaponId)
      .map(i => ({
        id: i.id, name: i.name, die: `D${i.system.accuracy}`, broken: i.system.broken, checked: this.draft.gear.has(i.id),
        fits: !i.system.skill || i.system.skill === this.draft.skillKey
      }));
  }

  _ctx() {
    const weapon = this.weapon;
    const accuracy = [];
    if (weapon && !weapon.system.broken) accuracy.push(...weapon.system.accuracyDice);
    const gearIds = [];
    for (const g of this._gear()) {
      if (!g.checked || g.broken) continue;
      const item = this.actor.items.get(g.id);
      accuracy.push(...(item.system.accuracyDice ?? [item.system.accuracy]));
      gearIds.push(g.id);
    }
    const isPC = this.actor.type === "character";
    const style = isPC ? Math.min(this.draft.style, this.actor.system.style.value, STYLE_SPEND_MAX) : 0;
    return {
      actor: this.actor,
      attributeKey: this.draft.attributeKey,
      skillKey: this.draft.skillKey,
      modifier: this.draft.difficulty + this.draft.modifier,
      accuracy,
      datalink: this.draft.datalink ? this.actor.datalinkDie : 0,
      ride: this.draft.ride,
      weaponId: weapon?.id ?? "",
      gearIds,
      styleSpent: style,
      help: Math.max(0, this.draft.help),
      passive: this.draft.passive
    };
  }

  async _prepareContext() {
    const ctx = this._ctx();
    const built = buildDice(ctx);
    const isPC = this.actor.type === "character";
    const attrs = Object.entries(ATTRIBUTES).map(([key, a]) => ({
      key, label: game.i18n.localize(a.label), selected: key === this.draft.attributeKey,
      die: this.actor.attributeDie(key), conditioned: this.actor.system.attributes[key]?.conditioned
    }));
    if (this.draft.skillKey === "drive" || this.draft.attributeKey === "maneuverability") {
      attrs.push({ key: "maneuverability", label: game.i18n.localize("TS.Vehicle.Maneuverability"), selected: this.draft.attributeKey === "maneuverability", die: this.actor.attributeDie("maneuverability", { ride: this.draft.ride }) });
    }
    const conditioned = this.actor.system.attributes[this.draft.attributeKey]?.conditioned;
    return {
      attributes: attrs,
      skills: [{ key: "", label: game.i18n.localize("TS.Roll.NoSkill") }, ...Object.entries(SKILLS).map(([key, s]) => ({
        key, label: game.i18n.localize(s.label), selected: key === this.draft.skillKey, die: this.actor.skillDie(key)
      }))],
      difficulty: DIFFICULTY.map(d => ({ value: d.value, label: game.i18n.localize(`TS.Difficulty.${d.key}`), selected: d.value === this.draft.difficulty })),
      gear: this._gear(),
      weapon: this.weapon,
      draft: this.draft,
      dice: built.dice,
      noDice: built.noDice,
      bonusStyle: built.bonusStyle,
      conditioned,
      conditionName: conditioned ? game.i18n.localize(`TS.Condition.${ATTRIBUTES[this.draft.attributeKey].condition}`) : "",
      isPC,
      style: isPC ? { have: this.actor.system.style.value, max: Math.min(STYLE_SPEND_MAX, this.actor.system.style.value) } : null,
      datalinkDie: this.actor.datalinkDie,
      isDrive: this.draft.attributeKey === "maneuverability"
    };
  }

  _onChangeForm(formConfig, event) {
    super._onChangeForm?.(formConfig, event);
    const el = event.target;
    const d = this.draft;
    if (el.name === "skillKey") {
      d.skillKey = el.value;
      if (el.value) d.attributeKey = SKILLS[el.value]?.attribute ?? d.attributeKey;
    } else if (el.name === "attributeKey") d.attributeKey = el.value;
    else if (el.name === "difficulty") d.difficulty = Number(el.value) || 0;
    else if (el.name === "modifier") d.modifier = Number(el.value) || 0;
    else if (el.name === "style") d.style = Number(el.value) || 0;
    else if (el.name === "help") d.help = Number(el.value) || 0;
    else if (el.name === "datalink") d.datalink = el.checked;
    else if (el.name === "ride") d.ride = el.value;
    else if (el.name === "passive") d.passive = el.checked;
    else if (el.dataset.gear) {
      if (el.checked) d.gear.add(el.dataset.gear);
      else d.gear.delete(el.dataset.gear);
    }
    this.render();
  }

  static async #onSubmit() {
    const ctx = this._ctx();
    const skill = SKILLS[ctx.skillKey];
    const attr = ATTRIBUTES[ctx.attributeKey];
    ctx.label = this.draft.label ?? this.weapon?.name ?? game.i18n.localize(skill?.label ?? attr?.label ?? "TS.Vehicle.Maneuverability");
    if (ctx.styleSpent) ctx.styleSpent = await this.actor.spendStyle(ctx.styleSpent);
    return rollSkill(ctx);
  }
}
