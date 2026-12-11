import { TEMPLATES, SPECS, ITEM_SIZES, AUGMENT_KINDS, TALENT_KINDS, LOCATIONS, SKILLS } from "../config.mjs";
import { dieOptions } from "./base-actor-sheet.mjs";

const { ItemSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin } = foundry.applications.api;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

export class TSItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["themed", "theme-light", "ts", "sheet", "item"],
    position: { width: 540, height: "auto" },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      use: TSItemSheet.#onUse,
      reliability: TSItemSheet.#onReliability,
      ammo: TSItemSheet.#onAmmo
    }
  };

  static PARTS = {
    header: { template: `${TEMPLATES}/item/header.hbs` },
    body: { template: `${TEMPLATES}/item/body.hbs` }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const item = this.item;
    const l = (list, prefix) => list.map(k => ({ key: k, label: k ? game.i18n.localize(`${prefix}.${k}`) : "—" }));
    return Object.assign(context, {
      item, system: item.system, editable: this.isEditable, type: item.type, [`is_${item.type}`]: true,
      typeLabel: game.i18n.localize(`TYPES.Item.${item.type}`),
      dieOptions: dieOptions(true),
      specOptions: l(Object.keys(SPECS), "TS.Spec"),
      sizeOptions: l(Object.keys(ITEM_SIZES), "TS.Size"),
      augmentKinds: l(AUGMENT_KINDS, "TS.AugmentKind"),
      talentKinds: l(TALENT_KINDS, "TS.TalentKind"),
      locationOptions: l(LOCATIONS, "TS.Location"),
      skillOptions: [{ key: "", label: "—" }, ...Object.entries(SKILLS).map(([k, s]) => ({ key: k, label: game.i18n.localize(s.label) }))],
      categoryOptions: l(["ranged", "melee"], "TS.WeaponCategory"),
      injuryKinds: l(["physical", "mental", "fabricant"], "TS.Crit.Kind"),
      timeOptions: l(["", "round", "stretch", "shift"], "TS.Time"),
      descriptionHTML: await TextEditor.enrichHTML(item.system.description ?? "", { relativeTo: item, secrets: item.isOwner })
    });
  }

  static #onUse() {
    return this.item.use();
  }

  static #onReliability() {
    return this.item.rollReliability();
  }

  static #onAmmo() {
    return this.item.rollAmmo();
  }
}
