import { TEMPLATES } from "../config.mjs";
import { TSActorSheet } from "./base-actor-sheet.mjs";

export class NpcSheet extends TSActorSheet {
  static DEFAULT_OPTIONS = {
    classes: ["npc"],
    position: { width: 640, height: 720 }
  };

  static PARTS = {
    body: { template: `${TEMPLATES}/actor/npc-sheet.hbs`, scrollable: [""] }
  };

  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    // In play mode only the skills the NPC actually has are listed.
    for (const a of context.attributes) a.shownSkills = this.isEditMode ? a.skills : a.skills.filter(s => s.value);
    context.armorDie = this.actor.system.armor ? `D${this.actor.system.armor}` : "—";
    context.descriptionHTML = await this._enrich(this.actor.system.description);
    context.notesHTML = await this._enrich(this.actor.system.notes);
    return context;
  }
}
