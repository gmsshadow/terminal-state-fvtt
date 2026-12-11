/**
 * Actor data models. Attribute and skill scores are stored as die sizes (6, 8, 10, 12; 0 = none).
 * Health, Resolve and Firewall store damage taken; their maxima are derived from attribute maxima.
 */
import { ATTRIBUTES, SKILLS, CONDITIONS, HAZARDS, SOCIAL_STATUS, CONCEPTS, HUMANITY_TYPES, STYLE_MAX } from "../config.mjs";
import {
  derivedStats, effectiveAttribute, repBand, creditChecksPerSession, startingRep, contactPool, initiativeTiebreak
} from "../dice/math.mjs";

const f = foundry.data.fields;
const str = (initial = "") => new f.StringField({ required: true, blank: true, initial });
const int = (initial = 0, opts = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...opts });
const bool = (initial = false) => new f.BooleanField({ initial });
const html = () => new f.HTMLField({ required: true, blank: true, initial: "" });
const die = (initial = 8) => int(initial, { min: 0, max: 12 });
const choice = (keys, initial) => new f.StringField({ required: true, blank: true, initial, choices: keys });

const attributeSchema = (initial = 8) => new f.SchemaField(
  Object.fromEntries(Object.keys(ATTRIBUTES).map(k => [k, new f.SchemaField({ max: die(initial) })]))
);
const skillSchema = (initial = 6) => new f.SchemaField(
  Object.fromEntries(Object.keys(SKILLS).map(k => [k, new f.SchemaField({ value: die(initial) })]))
);
const track = () => new f.SchemaField({ damage: int(0, { min: 0 }), bonus: int(0) });

/** Shared by characters and NPCs. */
class StatsData extends foundry.abstract.TypeDataModel {
  static statsSchema({ attribute = 8, skill = 6 } = {}) {
    return {
      attributes: attributeSchema(attribute),
      skills: skillSchema(skill),
      health: track(),
      resolve: track(),
      firewall: track(),
      conditions: new f.SchemaField(Object.fromEntries(Object.keys(CONDITIONS).map(k => [k, bool(false)]))),
      initiativeBonus: int(0)
    };
  }

  prepareDerivedData() {
    const maxes = Object.fromEntries(Object.entries(this.attributes).map(([k, a]) => [k, a.max]));
    const d = derivedStats(maxes);
    // Effective attribute die after Conditions.
    for (const [k, a] of Object.entries(this.attributes)) {
      const cond = ATTRIBUTES[k].condition;
      a.condition = cond;
      a.conditioned = Boolean(this.conditions[cond]);
      a.value = effectiveAttribute(a.max, a.conditioned ? 1 : 0);
    }
    for (const key of ["health", "resolve", "firewall"]) {
      const t = this[key];
      t.max = Math.max(0, d[key] + (t.bonus ?? 0));
      t.value = Math.max(0, t.max - (t.damage ?? 0));
      t.broken = t.max > 0 && t.value <= 0;
    }
    this.augmentLimit = d.augmentLimit;
    this.carryCapacity = d.carryCapacity;
    this.conditionCount = Object.values(this.conditions).filter(Boolean).length;
    this.broken = this.health.broken || this.resolve.broken || this.conditionCount >= 4;
    this.tiebreak = initiativeTiebreak(this.attributes.flex.max);
  }
}

/* -------------------------------------------- */
/*  Character                                   */
/* -------------------------------------------- */

const vehicleBlock = () => new f.SchemaField({
  name: str(""), type: str(""), skill: str(""), upgrades: str(""),
  maneuverability: die(0), hull: int(0, { min: 0 }), hullMax: int(0, { min: 0 }), armor: die(0), ssp: int(0),
  speed: int(0), range: str(""), fuel: int(0), size: str(""), cc: int(0), cargo: str(""), wrecked: bool(false)
});

export class CharacterData extends StatsData {
  static defineSchema() {
    return {
      ...this.statsSchema(),
      handle: str(""),
      background: new f.SchemaField({
        humanity: choice(["", ...Object.keys(HUMANITY_TYPES)], "human"),
        socialStatus: choice(["", ...Object.keys(SOCIAL_STATUS)], "citizen"),
        origin: str(""), corpAuthority: str(""), crewTheme: str(""),
        lifestyle: str(""), dressCode: str(""), accommodations: str("")
      }),
      concept: choice(["", ...Object.keys(CONCEPTS)], ""),
      profession: str(""),
      abilities: str(""),
      pride: new f.SchemaField({ text: str(""), used: bool(false), lost: bool(false) }),
      problem: str(""),
      purpose: str(""),
      crits: str(""), trauma: str(""), glitches: str(""),
      rep: new f.SchemaField({ value: int(5, { min: 0 }) }),
      cred: new f.SchemaField({ value: die(8), checksUsed: int(0, { min: 0 }) }),
      style: new f.SchemaField({ value: int(0, { min: 0, max: STYLE_MAX }), start: int(0, { min: 0, max: STYLE_MAX }) }),
      ap: new f.SchemaField({ earned: int(0, { min: 0 }), spent: int(0, { min: 0 }) }),
      contactBonus: int(0),
      relationships: new f.ArrayField(new f.SchemaField({ pc: str(""), relationship: str(""), ally: bool(false), rival: bool(false) }), {
        initial: () => Array.from({ length: 5 }, () => ({ pc: "", relationship: "", ally: false, rival: false }))
      }),
      appearance: new f.SchemaField({
        hair: str(""), face: str(""), clothes: str(""), affectation: str(""),
        age: str(""), height: str(""), weight: str(""), description: str("")
      }),
      hazards: new f.SchemaField({
        radiation: int(0, { min: 0, max: 10 }),
        ...Object.fromEntries(HAZARDS.map(h => [h, bool(false)]))
      }),
      addiction: new f.SchemaField({ drug: str(""), dependency: int(0, { min: 0, max: 10 }), overdose: bool(false) }),
      drone: vehicleBlock(),
      vehicle: vehicleBlock(),
      biography: html(),
      notes: html()
    };
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    const band = repBand(this.rep.value);
    const status = SOCIAL_STATUS[this.background.socialStatus];
    const isIdol = this.concept === "idol";
    this.rep.rating = band.rating;
    this.rep.renown = band.renown;
    this.rep.social = band.social;
    this.rep.contactBonus = band.contactBonus;
    this.rep.pay = band.pay;
    this.rep.dmz = Math.max(0, this.rep.value + (isIdol ? 0 : status?.dmz ?? 0));
    this.rep.suggested = startingRep(status?.rep ?? 0, CONCEPTS[this.concept]?.rep ?? 0, HUMANITY_TYPES[this.background.humanity]?.rep ?? 0);
    this.cred.start = band.rating;
    this.cred.checksMax = creditChecksPerSession(this.rep.value);
    this.cred.checksLeft = Math.max(0, this.cred.checksMax - this.cred.checksUsed);
    this.ap.value = Math.max(0, this.ap.earned - this.ap.spent);
    this.contactPool = contactPool(this.background.socialStatus === "corp", band.contactBonus + this.contactBonus);
    this.style.max = STYLE_MAX;
    this.pride.available = Boolean(this.pride.text) && !this.pride.used && !this.pride.lost;
  }
}

/* -------------------------------------------- */
/*  NPC                                         */
/* -------------------------------------------- */

export class NpcData extends StatsData {
  static defineSchema() {
    return {
      ...this.statsSchema({ skill: 0 }),
      role: str(""),
      armor: die(0),
      minor: bool(true),
      description: html(),
      notes: html()
    };
  }
}

/* -------------------------------------------- */
/*  Drone / vehicle                             */
/* -------------------------------------------- */

export class VehicleData extends foundry.abstract.TypeDataModel {
  static defineSchema() {
    return {
      kind: choice(["drone", "vehicle"], "vehicle"),
      type: str(""),
      maneuverability: die(8),
      hull: new f.SchemaField({ value: int(3, { min: 0 }), max: int(3, { min: 0 }) }),
      armor: die(0),
      ssp: int(0),
      speed: int(0),
      range: str(""),
      fuel: int(0, { min: 0 }),
      size: str(""),
      cc: int(0, { min: 0 }),
      cargo: str(""),
      upgrades: str(""),
      wrecked: bool(false),
      description: html()
    };
  }

  prepareDerivedData() {
    this.wreckedNow = this.wrecked || (this.hull.max > 0 && this.hull.value <= 0);
  }
}
