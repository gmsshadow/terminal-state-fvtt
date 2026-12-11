/**
 * Item data models: talents, augments, weapons, armor, gear, apps, contacts and critical injuries.
 * Accuracy/reliability, armor rating, ammo and spec-based dice are stored as die sizes (0 = none).
 */
import { SPECS, ITEM_SIZES, AUGMENT_KINDS, TALENT_KINDS, LOCATIONS, SKILLS } from "../config.mjs";

const f = foundry.data.fields;
const str = (initial = "") => new f.StringField({ required: true, blank: true, initial });
const int = (initial = 0, opts = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...opts });
const num = (initial = 0, opts = {}) => new f.NumberField({ required: true, nullable: false, initial, ...opts });
const bool = (initial = false) => new f.BooleanField({ initial });
const html = () => new f.HTMLField({ required: true, blank: true, initial: "" });
const die = (initial = 0) => int(initial, { min: 0, max: 12 });
const choice = (keys, initial) => new f.StringField({ required: true, blank: true, initial, choices: keys });
const spec = () => choice(Object.keys(SPECS), "consumer");
const size = () => choice(Object.keys(ITEM_SIZES), "standard");

class BaseItemData extends foundry.abstract.TypeDataModel {
  static baseSchema() {
    return { description: html() };
  }
}

export class TalentData extends BaseItemData {
  static defineSchema() {
    return { ...this.baseSchema(), kind: choice(TALENT_KINDS, "general"), boost: str(""), concept: str("") };
  }
}

export class AugmentData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      kind: choice(AUGMENT_KINDS, "cybernetic"),
      spec: spec(),
      location: choice(LOCATIONS, ""),
      effects: str(""),
      /** How many slots of the Augmentation Limit this takes. */
      load: int(1, { min: 0 }),
      shutdown: bool(false)
    };
  }

  prepareDerivedData() {
    this.datalinkDie = this.kind === "datalink" && !this.shutdown ? SPECS[this.spec]?.datalink ?? 0 : 0;
  }
}

export class WeaponData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      category: choice(["ranged", "melee"], "ranged"),
      type: str(""),
      skill: choice(Object.keys(SKILLS), "shoot"),
      damage: int(1, { min: 0 }),
      critThreshold: int(3, { min: 0 }),
      /** Accuracy/reliability die, current and as built. */
      accuracy: die(8),
      accuracyMax: die(8),
      ammo: die(0),
      reloads: new f.SchemaField({ value: int(0, { min: 0 }), max: int(0, { min: 0 }) }),
      projectile: str(""),
      range: str(""),
      size: size(),
      grip: str(""),
      spec: spec(),
      upgrades: str(""),
      features: str(""),
      equipped: bool(true)
    };
  }

  prepareDerivedData() {
    this.broken = this.accuracyMax > 0 ? this.accuracy <= 0 : false;
    this.weight = ITEM_SIZES[this.size] ?? 1;
    /** Rare items roll two accuracy dice. */
    this.accuracyDice = this.broken || !this.accuracy ? [] : (this.spec === "rare" ? [this.accuracy, this.accuracy] : [this.accuracy]);
  }
}

export class ArmorData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      rating: die(8),
      ratingMax: die(8),
      spec: spec(),
      shield: bool(false),
      upgrades: str(""),
      weight: num(1, { min: 0 }),
      equipped: bool(true)
    };
  }

  prepareDerivedData() {
    this.broken = this.rating <= 0;
  }
}

export class GearData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      effects: str(""),
      spec: spec(),
      weight: num(1, { min: 0 }),
      quantity: int(1, { min: 0 }),
      /** Optional accuracy/reliability die when the gear helps a roll. */
      accuracy: die(0),
      accuracyMax: die(0),
      skill: choice(["", ...Object.keys(SKILLS)], ""),
      equipped: bool(true)
    };
  }

  prepareDerivedData() {
    this.broken = this.accuracyMax > 0 && this.accuracy <= 0;
  }
}

export class AppData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      bpl: int(1, { min: 0 }),
      type: str(""),
      range: str(""),
      rt: str(""),
      lt: str(""),
      skill: choice(["", ...Object.keys(SKILLS)], "datamine")
    };
  }
}

export class ContactData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      role: str(""),
      rank: int(1, { min: 0 }),
      favor: int(0, { min: 0 }),
      debt: int(0, { min: 0 })
    };
  }
}

export class InjuryData extends BaseItemData {
  static defineSchema() {
    return {
      ...this.baseSchema(),
      kind: choice(["physical", "mental", "fabricant"], "physical"),
      location: choice(LOCATIONS, ""),
      lethal: bool(false),
      timeLimit: choice(["", "round", "stretch", "shift"], ""),
      effect: str(""),
      healing: str(""),
      permanent: bool(false)
    };
  }
}
