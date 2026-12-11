import { ATTRIBUTES, CONDITIONS, SKILLS, STYLE_MAX } from "../config.mjs";
import { addEdge } from "../helpers/edge.mjs";
import { postCard, rollArmor } from "../dice/rolls.mjs";

export class TSActor extends Actor {
  /** Roll data for formulas and initiative (1d10 + flex tie-breaker). */
  getRollData() {
    const data = super.getRollData();
    data.tiebreak = this.system.tiebreak ?? 0;
    return data;
  }

  get isPC() {
    return this.type === "character";
  }

  /** Effective attribute die (after Conditions). Drive uses the active vehicle/drone's Maneuverability. */
  attributeDie(key, { ride = "vehicle" } = {}) {
    if (key === "maneuverability") return this.system[ride]?.maneuverability ?? 0;
    return this.system.attributes?.[key]?.value ?? 0;
  }

  skillDie(key) {
    return this.system.skills?.[key]?.value ?? 0;
  }

  /** Datalink die from an installed datalink augment (best one). */
  get datalinkDie() {
    return Math.max(0, ...this.items.filter(i => i.type === "augment").map(i => i.system.datalinkDie ?? 0));
  }

  get equippedArmor() {
    return this.items.find(i => i.type === "armor" && i.system.equipped && !i.system.shield && !i.system.broken) ?? null;
  }

  /** Rows of carrying capacity in use. */
  get carried() {
    return this.items.reduce((n, i) => {
      if (["gear", "armor"].includes(i.type)) return n + (i.system.weight ?? 0) * (i.type === "gear" ? Math.max(1, i.system.quantity) : 1);
      if (i.type === "weapon") return n + (i.system.weight ?? 0);
      return n;
    }, 0);
  }

  get augmentLoad() {
    return this.items.filter(i => i.type === "augment").reduce((n, i) => n + (i.system.load ?? 0), 0);
  }

  /* -------------------------------------------- */
  /*  Style                                       */
  /* -------------------------------------------- */

  async addStyle(n) {
    if (!this.isPC || !n) return 0;
    const cur = this.system.style.value;
    const next = Math.clamp(cur + n, 0, STYLE_MAX);
    await this.update({ "system.style.value": next });
    return next - cur;
  }

  /** Spend Style: the Referee gains the same amount of Edge. */
  async spendStyle(n) {
    if (!this.isPC || n <= 0) return 0;
    const spent = Math.min(n, this.system.style.value);
    if (!spent) return 0;
    await this.update({ "system.style.value": this.system.style.value - spent });
    await addEdge(spent);
    return spent;
  }

  /* -------------------------------------------- */
  /*  Harm                                        */
  /* -------------------------------------------- */

  /** Take the Condition tied to an attribute. Returns false if it was already held. */
  async gainCondition(attributeKey) {
    const key = ATTRIBUTES[attributeKey]?.condition;
    if (!key || this.system.conditions[key]) return false;
    await this.update({ [`system.conditions.${key}`]: true });
    return true;
  }

  /**
   * Physical damage. Rolls the equipped armor first (if asked), then lowers Health.
   * Damage when already Broken, or a crit-threshold hit that gets through, means a critical injury.
   */
  async applyDamage({ amount, crit = false, armor = true, source = "" } = {}) {
    let dmg = Math.max(0, amount);
    const lines = [];
    const armorItem = this.type === "npc" ? null : this.equippedArmor;
    const npcArmor = this.type === "npc" ? this.system.armor : 0;
    if (armor && dmg && (armorItem || npcArmor)) {
      const res = await rollArmor({ actor: this, armor: armorItem, rating: npcArmor, damage: dmg, silent: true });
      dmg = res.damage;
      lines.push(game.i18n.format("TS.Damage.ArmorBlocked", { n: res.blocked }));
      if (res.degrade) lines.push(game.i18n.format("TS.Damage.ArmorDegraded", { n: res.degrade }));
    }
    const wasBroken = this.system.health.broken;
    const before = this.system.health.value;
    if (dmg) await this.update({ "system.health.damage": this.system.health.damage + Math.min(dmg, before) });
    const nowBroken = this.system.health.broken;
    lines.unshift(game.i18n.format("TS.Damage.Taken", { n: dmg, track: game.i18n.localize("TS.Track.health") }));
    let critical = false;
    if (dmg && (wasBroken || (crit && dmg > 0))) critical = true;
    if (!wasBroken && nowBroken) {
      lines.push(game.i18n.localize("TS.Damage.Broken"));
      critical = true;
    }
    if (this.type === "npc" && this.system.minor && critical) lines.push(game.i18n.localize("TS.Damage.MinorNpcOut"));
    await postCard({
      title: game.i18n.localize("TS.Damage.Title"), subtitle: this.name, outcome: critical ? "failure" : "info",
      outcomeLabel: critical ? game.i18n.localize("TS.Damage.Critical") : `${this.system.health.value}/${this.system.health.max}`,
      lines: [source, ...lines].filter(Boolean),
      buttons: critical ? [{ action: "rollCrit", label: game.i18n.localize("TS.Crit.Roll"), icon: "fa-solid fa-skull", data: { kind: "physical" } }] : []
    }, { actor: this, flags: { type: "damage", actorUuid: this.uuid } });
    return { damage: dmg, critical };
  }

  /** Stress lowers Resolve; at zero, a breakdown (mental trauma). Breach lowers Firewall. */
  async applyTrack(track, amount) {
    const t = this.system[track];
    if (!t || !amount) return;
    const wasBroken = t.broken;
    await this.update({ [`system.${track}.damage`]: Math.max(0, Math.min(t.max, t.damage + amount)) });
    const now = this.system[track];
    const lines = [game.i18n.format("TS.Damage.Taken", { n: amount, track: game.i18n.localize(`TS.Track.${track}`) })];
    const trauma = track === "resolve" && amount > 0 && (wasBroken || now.broken);
    if (trauma) lines.push(game.i18n.localize("TS.Damage.Breakdown"));
    await postCard({
      title: game.i18n.localize(`TS.Track.${track}`), subtitle: this.name, outcome: trauma ? "failure" : "info",
      outcomeLabel: `${now.value}/${now.max}`, lines,
      buttons: trauma ? [{ action: "rollCrit", label: game.i18n.localize("TS.Crit.RollTrauma"), icon: "fa-solid fa-brain", data: { kind: "mental" } }] : []
    }, { actor: this, flags: { type: "damage", actorUuid: this.uuid } });
  }

  /** Healing: recover damage/stress/breach points. */
  async heal(track, amount) {
    const t = this.system[track];
    if (!t) return;
    return this.update({ [`system.${track}.damage`]: Math.max(0, t.damage - amount) });
  }

  /* -------------------------------------------- */
  /*  Session and scenario resets                 */
  /* -------------------------------------------- */

  /** Start of a session: Style to its starting value, Pride and credit checks back. */
  async newSession() {
    if (!this.isPC) return;
    const update = { "system.style.value": this.system.style.start, "system.cred.checksUsed": 0 };
    if (!this.system.pride.lost) update["system.pride.used"] = false;
    return this.update(update);
  }

  /** Start of a scenario: Cred back to its starting die (the Rep rating). */
  async newScenario() {
    if (!this.isPC) return;
    return this.update({ "system.cred.value": this.system.cred.start });
  }

  /* -------------------------------------------- */

  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    const proto = { actorLink: this.type === "character" };
    if (this.type === "character") Object.assign(proto, { disposition: 1, sight: { enabled: true } });
    this.updateSource({ prototypeToken: proto });
  }
}

export const SKILL_KEYS = Object.keys(SKILLS);
export const CONDITION_KEYS = Object.keys(CONDITIONS);
