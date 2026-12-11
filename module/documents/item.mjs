import { RollDialog } from "../apps/roll-dialog.mjs";
import { postCard, rollCheck } from "../dice/rolls.mjs";

const TextEditor = () => foundry.applications.ux.TextEditor.implementation;

export class TSItem extends Item {
  /** Use the item: weapons and apps open the roll dialog, everything else posts to chat. */
  async use() {
    const actor = this.actor;
    if (actor && this.type === "weapon") return new RollDialog(actor, { weaponId: this.id, skillKey: this.system.skill }).render(true);
    if (actor && this.type === "app" && this.system.skill) {
      return new RollDialog(actor, { skillKey: this.system.skill, appId: this.id, label: this.name }).render(true);
    }
    return this.toChat();
  }

  async toChat() {
    const description = await TextEditor().enrichHTML(this.system.description ?? "", { relativeTo: this });
    const lines = [this.system.effects, this.system.effect, description].filter(Boolean);
    return postCard({ title: this.name, subtitle: game.i18n.localize(`TYPES.Item.${this.type}`), outcome: "info", lines }, { actor: this.actor });
  }

  /** Reliability (accuracy) check: two dice, each 1 steps it down. */
  async rollReliability() {
    if (!this.system.accuracy) return;
    return rollCheck({
      actor: this.actor, size: this.system.accuracy, label: game.i18n.format("TS.Check.Reliability", { name: this.name }),
      apply: v => this.update({ "system.accuracy": v })
    });
  }

  /** Ammo supply roll after a fight. */
  async rollAmmo() {
    if (this.type !== "weapon" || !this.system.ammo) return;
    return rollCheck({
      actor: this.actor, size: this.system.ammo, label: game.i18n.format("TS.Check.Ammo", { name: this.name }),
      apply: v => this.update({ "system.ammo": v })
    });
  }
}
