/**
 * Pure Terminal State dice maths. No Foundry globals, so it is unit tested in Node.
 *
 * A roll is two base dice (attribute + skill), D6 to D12. A 6+ is a success, a 10+ is two.
 * Accuracy, datalink and Pride dice add successes but are never pushed and never cause a mishap.
 */
import { DIE_SIZES, REP_BANDS } from "../config.mjs";

export const BASE_SOURCES = ["attribute", "skill"];

/** Successes one die result is worth. */
export function successesFor(result) {
  if (result >= 10) return 2;
  if (result >= 6) return 1;
  return 0;
}

/** One step up (max 12) or down (6 steps down to 0, i.e. no die). */
export function stepUp(size) {
  if (!size) return 6;
  return DIE_SIZES[Math.min(3, DIE_SIZES.indexOf(size) + 1)] ?? 12;
}
export function stepDown(size) {
  const i = DIE_SIZES.indexOf(size);
  return i <= 0 ? 0 : DIE_SIZES[i - 1];
}

/** Step a die size by n (+ up, - down). Never above 12; at or below 0 means no die. */
export function stepBy(size, n) {
  let s = size;
  for (let i = 0; i < Math.abs(n); i++) s = n > 0 ? stepUp(s) : stepDown(s);
  return s;
}

/** Attribute die after Conditions (one step down per Condition on that attribute). */
export function effectiveAttribute(max, conditionSteps = 0) {
  return stepBy(max, -conditionSteps);
}

/**
 * Build the base dice for a roll.
 * Positive modifiers step up the HIGHER base die first until D12, then the other. Each step that
 * cannot be applied (both at D12) is worth one Style instead.
 * Negative modifiers step down the LOWER base die first; a D6 stepped down is removed. Then the other.
 * If no base dice are left, the roll is 2D6 that needs both dice to show 6+ ("no dice").
 * @param {object} p
 * @param {number} p.attribute  Attribute die size after Conditions (0 if stepped away)
 * @param {number} [p.skill]    Skill die size (0 = none)
 * @param {number} [p.modifier] Net step modifier
 * @returns {{dice:{source:string,size:number}[], bonusStyle:number, noDice:boolean}}
 */
export function buildBaseDice({ attribute = 8, skill = 0, modifier = 0 } = {}) {
  const dice = [];
  if (attribute) dice.push({ source: "attribute", size: attribute });
  if (skill) dice.push({ source: "skill", size: skill });
  let bonusStyle = 0;
  for (let i = 0; i < Math.abs(modifier); i++) {
    if (modifier > 0) {
      if (!dice.length) { dice.push({ source: "attribute", size: 6 }); continue; }
      const sorted = [...dice].sort((a, b) => b.size - a.size);
      const target = sorted.find(d => d.size < 12);
      if (!target) { bonusStyle++; continue; }
      target.size = stepUp(target.size);
    } else {
      if (!dice.length) break;
      const sorted = [...dice].sort((a, b) => a.size - b.size);
      const target = sorted[0];
      target.size = stepDown(target.size);
      if (!target.size) dice.splice(dice.indexOf(target), 1);
    }
  }
  if (!dice.length) {
    return { dice: [{ source: "attribute", size: 6 }, { source: "skill", size: 6 }], bonusStyle, noDice: true };
  }
  return { dice, bonusStyle, noDice: false };
}

/**
 * Summarise rolled dice.
 * @param {{source:string,size:number,result:number}[]} dice
 * @param {object} [opts]
 * @param {boolean} [opts.noDice]       2D6 desperate roll: one success only if both show 6+
 * @param {number} [opts.autoSuccess]   Style spent, help, etc.
 * @param {number} [opts.converted]     Successes turned into Style after a push
 */
export function summarise(dice, { noDice = false, autoSuccess = 0, converted = 0 } = {}) {
  const base = dice.filter(d => BASE_SOURCES.includes(d.source));
  let rolled;
  if (noDice) rolled = base.length && base.every(d => d.result >= 6) ? 1 : 0;
  else rolled = dice.reduce((n, d) => n + successesFor(d.result), 0);
  const ones = base.filter(d => d.result === 1).length;
  const mishap = base.length > 0 && base.every(d => d.result === 1);
  const successes = Math.max(0, rolled + autoSuccess - converted);
  return { successes, rolled, ones, mishap };
}

/** Which dice a push re-rolls: base dice that are not already successes. */
export function pushMask(dice) {
  return dice.map(d => BASE_SOURCES.includes(d.source) && successesFor(d.result) === 0);
}

/** Attack damage: weapon damage plus one per success beyond the first. */
export function attackDamage(base, successes) {
  return successes > 0 ? base + successes - 1 : 0;
}

/** A critical injury is inflicted when successes reach the weapon's crit threshold. */
export function isCrit(successes, critThreshold) {
  return critThreshold > 0 && successes >= critThreshold;
}

/**
 * Armor roll: two dice of the armor rating. Each success removes one damage. If damage still gets
 * through, each 1 rolled steps the armor rating down.
 * @returns {{damage:number, blocked:number, degrade:number}}
 */
export function armorResult(damage, results) {
  const blocked = results.reduce((n, r) => n + successesFor(r), 0);
  const left = Math.max(0, damage - blocked);
  const degrade = left > 0 ? results.filter(r => r === 1).length : 0;
  return { damage: left, blocked: Math.min(blocked, damage), degrade };
}

/** Credit, ammo and reliability checks: roll two dice of the rating; step it down once per 1. */
export function checkAfter(size, results) {
  return stepBy(size, -results.filter(r => r === 1).length);
}

/** Opposed roll: each of the defender's successes cancels one of the attacker's. Ties fail. */
export function opposed(attacker, defender) {
  const net = attacker - defender;
  return { net: Math.max(0, net), win: net > 0, tie: net === 0 };
}

/* -------------------------------------------- */
/*  Derived stats                               */
/* -------------------------------------------- */

export function derivedStats({ body = 8, flex = 8, tech = 8, cool = 8 } = {}) {
  return {
    health: Math.floor((body + flex) / 4),
    resolve: Math.floor((tech + cool) / 4),
    firewall: Math.floor((flex + tech) / 4),
    augmentLimit: Math.floor((body + cool) / 2),
    carryCapacity: Math.floor((body + tech) / 2)
  };
}

export function repBand(rep) {
  const r = Math.max(0, Math.floor(rep ?? 0));
  return REP_BANDS.find(b => r >= b.min && r <= b.max) ?? REP_BANDS[0];
}

/** Credit checks allowed per session: Rep / 2, at most 6. */
export function creditChecksPerSession(rep) {
  return Math.min(6, Math.floor(Math.max(0, rep) / 2));
}

/** Starting Rep from social status, concept and humanity type modifiers. */
export function startingRep(status = 0, concept = 0, humanity = 0) {
  return Math.max(0, status + concept + humanity);
}

/** Contact pool: 2 (4 for Corps) plus the Rep contact bonus. */
export function contactPool(isCorp, contactBonus) {
  return Math.max(0, (isCorp ? 4 : 2) + contactBonus);
}

/** AP to advance an attribute: the new die max times three. */
export function attributeAdvanceCost(current) {
  const next = stepUp(current);
  return next > current ? next * 3 : 0;
}

/** AP for the nth concept talent ability (counting the new one) is n × 5. */
export function conceptAdvanceCost(abilitiesAfter) {
  return abilitiesAfter * 5;
}

/** Initiative: D10, ties broken by the higher Flex. Encoded as a decimal tie-breaker. */
export function initiativeTiebreak(flex) {
  return Math.round((flex ?? 0)) / 100;
}

export const d66 = (tens, units) => tens * 10 + units;
