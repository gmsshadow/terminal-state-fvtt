import { TEMPLATES } from "../config.mjs";
import { dieOptions } from "./base-actor-sheet.mjs";
import { rollArmor } from "../dice/rolls.mjs";

const { ActorSheetV2 } = foundry.applications.sheets;
const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const TextEditor = foundry.applications.ux.TextEditor.implementation;

/** Drones and vehicles: Maneuverability, Hull, Armor, SSP and the rest. Drivers roll DRIVE from their own sheet. */
export class VehicleSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["themed", "theme-light", "ts", "sheet", "actor", "vehicle"],
    position: { width: 560, height: 620 },
    form: { submitOnChange: true },
    window: { resizable: true },
    actions: {
      hull: VehicleSheet.#onHull,
      rollArmor: VehicleSheet.#onRollArmor
    }
  };

  static PARTS = { body: { template: `${TEMPLATES}/actor/vehicle-sheet.hbs`, scrollable: [""] } };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const sys = this.actor.system;
    return Object.assign(context, {
      actor: this.actor, system: sys, editable: this.isEditable, dieOptions: dieOptions(true),
      kindOptions: ["drone", "vehicle"].map(k => ({ key: k, label: game.i18n.localize(`TS.Ride.${k}`) })),
      hullBoxes: Array.from({ length: Math.min(20, sys.hull.max) }, (_, i) => ({ n: i + 1, filled: i < sys.hull.value })),
      descriptionHTML: await TextEditor.enrichHTML(sys.description ?? "", { relativeTo: this.actor })
    });
  }

  static #onHull(event, target) {
    const h = this.actor.system.hull;
    let v = Number(target.dataset.value);
    if (v === h.value) v -= 1;
    return this.actor.update({ "system.hull.value": Math.clamp(v, 0, h.max) });
  }

  static async #onRollArmor() {
    const sys = this.actor.system;
    if (!sys.armor) return;
    const damage = await DialogV2.prompt({
      window: { title: this.actor.name }, classes: ["themed", "theme-light", "ts"],
      content: `<div class="form-group"><label>${game.i18n.localize("TS.Armor.Incoming")}</label><input type="number" name="n" value="1" min="0"></div>`,
      ok: { callback: (e, b) => Number(b.form.elements.n.value) || 0 }, rejectClose: false
    });
    if (!damage) return;
    const res = await rollArmor({ actor: this.actor, rating: sys.armor, damage });
    if (res.damage) await this.actor.update({ "system.hull.value": Math.max(0, sys.hull.value - res.damage) });
  }
}
