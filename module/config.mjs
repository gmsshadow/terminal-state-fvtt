/**
 * Terminal State constants: the fixed attributes, skills, conditions and tables the system is built on.
 * Labels are i18n keys (lang/en.json). Numbers are game facts; no rules text is reproduced here.
 */
export const SYSTEM_ID = "terminal-state";
export const TEMPLATES = `systems/${SYSTEM_ID}/templates`;

/** Die sizes, lowest first. 0 = no die. */
export const DIE_SIZES = [6, 8, 10, 12];

export const ATTRIBUTES = {
  body: { label: "TS.Attribute.body", category: "physical", condition: "wounded" },
  flex: { label: "TS.Attribute.flex", category: "physical", condition: "fatigued" },
  tech: { label: "TS.Attribute.tech", category: "mental", condition: "confused" },
  cool: { label: "TS.Attribute.cool", category: "mental", condition: "unnerved" }
};

/** The twelve attribute skills plus Drive, which rolls with a vehicle's Maneuverability. */
export const SKILLS = {
  endure: { attribute: "body" }, force: { attribute: "body" }, melee: { attribute: "body" },
  agility: { attribute: "flex" }, shoot: { attribute: "flex" }, stealth: { attribute: "flex" },
  datamine: { attribute: "tech" }, fix: { attribute: "tech" }, heal: { attribute: "tech" },
  observe: { attribute: "cool" }, persuade: { attribute: "cool" }, street: { attribute: "cool" },
  drive: { attribute: "maneuverability" }
};
for (const [k, s] of Object.entries(SKILLS)) s.label = `TS.Skill.${k}`;

/** One condition per attribute; each steps that attribute down once. All four = Broken. */
export const CONDITIONS = {
  wounded: { attribute: "body" },
  fatigued: { attribute: "flex" },
  confused: { attribute: "tech" },
  unnerved: { attribute: "cool" }
};

export const HAZARDS = ["sick", "hungry", "thirsty", "cold", "blinded", "exhausted"];

/** Difficulty steps offered in the roll dialog. */
export const DIFFICULTY = [
  { value: 3, key: "trivial" }, { value: 2, key: "simple" }, { value: 1, key: "easy" }, { value: 0, key: "average" },
  { value: -1, key: "demanding" }, { value: -2, key: "hard" }, { value: -3, key: "formidable" }
];

export const HUMANITY_TYPES = { fabricant: { rep: -1 }, human: { rep: 0 }, neo: { rep: 1 }, ringer: { rep: 0 } };

/** Social status: base Rep, and the Rep change in the DMZ. */
export const SOCIAL_STATUS = {
  exile: { rep: 3, dmz: 3 }, cop: { rep: 4, dmz: -1 }, punk: { rep: 4, dmz: 1 },
  citizen: { rep: 5, dmz: 0 }, corp: { rep: 6, dmz: -3 }, elite: { rep: 7, dmz: -5 }
};

export const CONCEPTS = {
  active: { rep: 0 }, errant: { rep: -1 }, factor: { rep: 2 }, ghost: { rep: -1 }, hacker: { rep: 0 },
  idol: { rep: 2 }, patch: { rep: 1 }, savant: { rep: 0 }, tank: { rep: 1 }
};

/** Rep bands: rating die, renown key, contact bonus, social steps, pay rate. */
export const REP_BANDS = [
  { min: 0, max: 0, rating: 0, renown: "unknown", contactBonus: -1, social: 0, pay: 0 },
  { min: 1, max: 4, rating: 6, renown: "local", contactBonus: 0, social: 0, pay: 1000 },
  { min: 5, max: 9, rating: 8, renown: "regional", contactBonus: 1, social: 1, pay: 10000 },
  { min: 10, max: 14, rating: 10, renown: "global", contactBonus: 2, social: 2, pay: 100000 },
  { min: 15, max: Infinity, rating: 12, renown: "offworld", contactBonus: 3, social: -1, pay: 1000000 }
];

/** Item spec: S/C/M/R. Datalink die and SSP adjustment by spec. */
export const SPECS = {
  street: { abbr: "S", datalink: 6, ssp: -1, step: -1 },
  consumer: { abbr: "C", datalink: 8, ssp: 0, step: 0 },
  military: { abbr: "M", datalink: 10, ssp: 2, step: 1 },
  rare: { abbr: "R", datalink: 12, ssp: 0, step: 1 }
};

export const ITEM_SIZES = { tiny: 0.25, light: 0.5, standard: 1, heavy: 2 };
export const AUGMENT_KINDS = ["cybernetic", "biomorphic", "cosmetic", "medical", "datalink"];
export const TALENT_KINDS = ["concept", "professional", "general"];
export const LOCATIONS = ["", "leg", "arm", "torso", "head"];

/** Hit location by D6 roll, with the called-shot step modifier. */
export const HIT_LOCATIONS = [
  { min: 1, max: 1, key: "leg", called: 0 },
  { min: 2, max: 3, key: "arm", called: -1 },
  { min: 4, max: 5, key: "torso", called: 0 },
  { min: 6, max: 6, key: "head", called: -2 }
];

export const STYLE_MAX = 10;
export const STYLE_SPEND_MAX = 3;
export const AP_PER_ADVANCE = 5;

export const TS = {
  ATTRIBUTES, SKILLS, CONDITIONS, HAZARDS, DIFFICULTY, HUMANITY_TYPES, SOCIAL_STATUS, CONCEPTS, REP_BANDS,
  SPECS, ITEM_SIZES, AUGMENT_KINDS, TALENT_KINDS, LOCATIONS, HIT_LOCATIONS, STYLE_MAX, STYLE_SPEND_MAX, AP_PER_ADVANCE
};
