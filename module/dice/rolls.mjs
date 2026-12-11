/**
 * Every Terminal State roll goes through here: skill rolls, pushes, Pride, Style, armor, credit /
 * ammo / reliability checks and critical injuries. The maths lives in dice/math.mjs.
 */
import { SYSTEM_ID, TEMPLATES, ATTRIBUTES, HIT_LOCATIONS, STYLE_MAX } from "../config.mjs";
import {
  buildBaseDice, summarise, pushMask, successesFor, attackDamage, isCrit, armorResult, checkAfter, stepDown, BASE_SOURCES
} from "./math.mjs";
import { getEdge, setEdge } from "../helpers/edge.mjs";

const { renderTemplate } = foundry.applications.handlebars;

export class TSRoll extends Roll {}

/* -------------------------------------------- */
/*  Dice helpers                                */
/* -------------------------------------------- */

/** Roll a list of {source,size} dice as one Foundry Roll (so Dice So Nice shows them all). */
export async function rollDice(dice) {
  if (!dice.length) return { roll: null, dice: [] };
  const groups = [];
  for (const d of dice) {
    const g = groups.find(x => x.source === d.source && x.size === d.size);
    if (g) g.n++;
    else groups.push({ source: d.source, size: d.size, n: 1 });
  }
  const formula = groups.map(g => `${g.n}d${g.size}[${g.source}]`).join(" + ");
  const roll = await new TSRoll(formula).evaluate();
  const out = [];
  roll.dice.forEach((term, i) => {
    const g = groups[i];
    for (const r of term.results) out.push({ source: g.source, size: g.size, result: r.result });
  });
  return { roll, dice: out };
}

async function showDice(roll) {
  if (roll && game.dice3d) await game.dice3d.showForRoll(roll, game.user, true);
}

export async function postCard(card, { actor = null, roll = null, flags = {}, whisper = null } = {}) {
  const content = await renderTemplate(`${TEMPLATES}/chat/card.hbs`, card);
  const data = { content, speaker: ChatMessage.getSpeaker({ actor }), flags: { [SYSTEM_ID]: flags } };
  if (roll) data.rolls = [roll];
  if (whisper) data.whisper = whisper;
  try {
    ChatMessage.applyMode(data, game.settings.get("core", "rollMode"));
  } catch {
    // Roll mode API differs between versions: post publicly rather than fail.
  }
  return ChatMessage.create(data);
}

const loc = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));

/* -------------------------------------------- */
/*  Skill rolls                                 */
/* -------------------------------------------- */

/**
 * Build every die for a roll.
 * @param {object} ctx
 * @param {Actor} ctx.actor
 * @param {string} ctx.attributeKey  body/flex/tech/cool or "maneuverability"
 * @param {string} [ctx.skillKey]
 * @param {number} [ctx.modifier]    Net steps (difficulty + other)
 * @param {number[]} [ctx.accuracy]  Accuracy dice sizes from weapons/gear
 * @param {number} [ctx.datalink]    Datalink die size (spoofing and custom hacks)
 * @param {string} [ctx.ride]        "vehicle" or "drone" for Drive rolls
 */
export function buildDice(ctx) {
  const { actor, attributeKey, skillKey = "", modifier = 0, accuracy = [], datalink = 0, ride = "vehicle" } = ctx;
  const attribute = actor.attributeDie(attributeKey, { ride });
  const skill = skillKey ? actor.skillDie(skillKey) : 0;
  const built = buildBaseDice({ attribute, skill, modifier });
  const dice = [...built.dice];
  for (const size of accuracy) if (size) dice.push({ source: "accuracy", size });
  if (datalink) dice.push({ source: "datalink", size: datalink });
  return { dice, bonusStyle: built.bonusStyle, noDice: built.noDice };
}

/** Can this actor push this roll at all? */
function pushAllowed(actor, ctx) {
  if (ctx.passive || ctx.styleSpent) return false;
  if (actor.type === "character" && actor.system.background.humanity === "fabricant" && ctx.skillKey) {
    if (actor.skillDie(ctx.skillKey) < 8) return false;
  }
  return true;
}

/**
 * Roll a skill or attribute and post a card that can be pushed.
 * @param {object} ctx  buildDice ctx plus label, weaponId, gearIds, appId, styleSpent, help, passive
 */
export async function rollSkill(ctx) {
  const actor = ctx.actor;
  const built = buildDice(ctx);
  const { roll, dice } = await rollDice(built.dice);
  const flags = {
    type: "skill",
    actorUuid: actor.uuid,
    label: ctx.label,
    attributeKey: ctx.attributeKey,
    skillKey: ctx.skillKey ?? "",
    modifier: ctx.modifier ?? 0,
    weaponId: ctx.weaponId ?? "",
    gearIds: ctx.gearIds ?? [],
    ride: ctx.ride ?? "vehicle",
    styleSpent: ctx.styleSpent ?? 0,
    help: ctx.help ?? 0,
    noDice: built.noDice,
    bonusStyle: built.bonusStyle,
    dice,
    pushed: false,
    prided: false,
    converted: 0,
    canPush: pushAllowed(actor, ctx),
    passive: Boolean(ctx.passive),
    notes: [],
    applied: {}
  };
  const initial = summarise(dice, { noDice: built.noDice });
  flags.initialMishap = initial.mishap;
  if (built.bonusStyle && actor.type === "character") {
    const got = await actor.addStyle(built.bonusStyle);
    if (got) flags.notes.push(loc("TS.Roll.OverStepStyle", { n: got }));
  }
  if (initial.mishap) flags.notes.push(loc(flags.gearIds.length || flags.weaponId ? "TS.Roll.MishapGear" : "TS.Roll.Mishap"));
  const message = await postCard(await skillCard(flags), { actor, roll, flags });
  return message;
}

/** Successes for a skill roll's flags. */
export function rollSummary(flags) {
  return summarise(flags.dice, { noDice: flags.noDice, autoSuccess: (flags.styleSpent ?? 0) + (flags.help ?? 0), converted: flags.converted ?? 0 });
}

function usedGear(actor, flags) {
  const ids = [flags.weaponId, ...(flags.gearIds ?? [])].filter(Boolean);
  return ids.map(id => actor?.items.get(id)).filter(i => i && i.system.accuracy);
}

/** Card data for a skill roll from its flags. */
export async function skillCard(flags) {
  const actor = flags.actorUuid ? await fromUuid(flags.actorUuid) : null;
  const sum = rollSummary(flags);
  const successes = sum.successes;
  const weapon = flags.weaponId ? actor?.items.get(flags.weaponId) : null;
  const isPC = actor?.type === "character";
  const lines = [];
  const buttons = [];

  if (flags.noDice) lines.push(loc("TS.Roll.NoDiceLine"));
  if (flags.styleSpent) lines.push(loc("TS.Roll.StyleSpentLine", { n: flags.styleSpent }));
  if (flags.help) lines.push(loc("TS.Roll.HelpLine", { n: flags.help }));
  if (flags.pushed) lines.push(loc("TS.Roll.PushedLine"));
  if (flags.prided) lines.push(loc("TS.Roll.PrideLine"));
  for (const note of flags.notes ?? []) lines.push(note);

  if (weapon && successes > 0) {
    const damage = attackDamage(weapon.system.damage, successes);
    const crit = isCrit(successes, weapon.system.critThreshold);
    lines.push(loc("TS.Roll.Damage", { n: damage }) + (crit ? ` · ${loc("TS.Roll.CritHit")}` : ""));
    buttons.push({ action: "applyDamage", label: loc("TS.Roll.ApplyDamage", { n: damage }), icon: "fa-solid fa-burst", data: { amount: damage, crit: crit ? 1 : 0 } });
  }

  const finished = flags.pushed || flags.prided;
  if (!finished && flags.canPush && !flags.initialMishap) {
    const label = isPC ? loc("TS.Roll.Push") : loc("TS.Roll.NpcPush");
    buttons.unshift({ action: "push", label, icon: "fa-solid fa-hand-fist", gm: !isPC });
  }
  if (isPC && successes === 0 && !flags.prided && !flags.styleSpent && actor.system.pride.available) {
    buttons.push({ action: "pride", label: loc("TS.Roll.InvokePride"), icon: "fa-solid fa-crown" });
  }
  if (isPC && flags.pushed && successes > 1 && actor.system.style.value < STYLE_MAX) {
    buttons.push({ action: "toStyle", label: loc("TS.Roll.ToStyle"), icon: "fa-solid fa-star" });
  }
  if (flags.initialMishap && !flags.applied.mishap && ATTRIBUTES[flags.attributeKey]) {
    buttons.push({ action: "mishapCondition", label: loc("TS.Roll.TakeCondition"), icon: "fa-solid fa-heart-crack" });
    if (usedGear(actor, flags).length) buttons.push({ action: "mishapGear", label: loc("TS.Roll.LowerReliability"), icon: "fa-solid fa-wrench" });
  }

  return {
    title: flags.label,
    subtitle: actor?.name ?? "",
    dice: flags.dice.map(d => ({
      ...d, success: successesFor(d.result) > 0 && !(flags.noDice && BASE_SOURCES.includes(d.source) && d.result < 6),
      double: !flags.noDice && successesFor(d.result) > 1, bane: d.result === 1 && BASE_SOURCES.includes(d.source),
      label: loc(`TS.Dice.${d.source}`)
    })),
    total: successes,
    outcome: successes > 0 ? "success" : "failure",
    outcomeLabel: successes > 0 ? loc(successes > 1 ? "TS.Roll.Successes" : "TS.Roll.Success", { n: successes }) : loc("TS.Roll.Failure"),
    mishap: sum.mishap,
    lines,
    buttons
  };
}

async function rerender(message, flags) {
  const content = await renderTemplate(`${TEMPLATES}/chat/card.hbs`, await skillCard(flags));
  return message.update({ content, [`flags.${SYSTEM_ID}`]: flags });
}

/* -------------------------------------------- */
/*  Pushing, Pride and Style                    */
/* -------------------------------------------- */

/**
 * Push: re-roll the base dice that are not successes (never accuracy or datalink dice).
 * A failed push costs a Condition but earns 1 Style; gear used rolls its reliability die.
 * Any 1 on a base die after the push is a fumble (or a jam with gear).
 * NPCs push only when the Referee spends 2 Edge.
 */
export async function pushRoll(message) {
  const flags = foundry.utils.deepClone(message.flags[SYSTEM_ID]);
  const actor = await fromUuid(flags.actorUuid);
  if (!actor?.isOwner) return ui.notifications.warn(loc("TS.Roll.NotYours"));
  if (flags.pushed || flags.prided || !flags.canPush || flags.initialMishap) return ui.notifications.warn(loc("TS.Roll.NoPush"));
  const isPC = actor.type === "character";
  if (!isPC) {
    if (!game.user.isGM) return;
    if (getEdge() < 2) return ui.notifications.warn(loc("TS.Edge.NotEnough", { n: 2 }));
    await setEdge(getEdge() - 2);
    flags.notes.push(loc("TS.Edge.Spent", { n: 2 }));
  }
  const mask = pushMask(flags.dice);
  const toRoll = flags.dice.filter((d, i) => mask[i]).map(d => ({ source: d.source, size: d.size }));
  const { roll, dice: rolled } = await rollDice(toRoll);
  await showDice(roll);
  let j = 0;
  flags.dice = flags.dice.map((d, i) => (mask[i] ? { ...d, result: rolled[j++].result, pushed: true } : d));
  flags.pushed = true;

  const sum = rollSummary(flags);
  const gear = usedGear(actor, flags);
  if (sum.successes === 0) {
    if (ATTRIBUTES[flags.attributeKey]) {
      const took = await actor.gainCondition(flags.attributeKey);
      const cond = loc(`TS.Condition.${ATTRIBUTES[flags.attributeKey].condition}`);
      flags.notes.push(took ? loc("TS.Push.Condition", { name: cond }) : loc("TS.Push.ConditionHeld", { name: cond }));
    }
    if (isPC) {
      const got = await actor.addStyle(1);
      if (got) flags.notes.push(loc("TS.Push.Style"));
    }
    for (const item of gear) {
      const r = await new TSRoll(`1d${item.system.accuracy}`).evaluate();
      if (r.total === 1) {
        await item.update({ "system.accuracy": stepDown(item.system.accuracy) });
        flags.notes.push(loc("TS.Push.GearDamaged", { name: item.name }));
      } else flags.notes.push(loc("TS.Push.GearHeld", { name: item.name, n: r.total }));
    }
  }
  if (sum.ones) flags.notes.push(loc(gear.length ? "TS.Push.Jam" : "TS.Push.Fumble"));
  return rerender(message, flags);
}

/** Pride: once per session after a failed roll, re-roll everything with an extra D12. Failing loses the Pride. */
export async function invokePride(message) {
  const flags = foundry.utils.deepClone(message.flags[SYSTEM_ID]);
  const actor = await fromUuid(flags.actorUuid);
  if (!actor?.isOwner || actor.type !== "character") return;
  if (!actor.system.pride.available) return ui.notifications.warn(loc("TS.Roll.PrideUnavailable"));
  if (flags.prided || flags.styleSpent || rollSummary(flags).successes > 0) return ui.notifications.warn(loc("TS.Roll.PrideUnavailable"));
  const toRoll = flags.dice.filter(d => d.source !== "pride").map(d => ({ source: d.source, size: d.size }));
  toRoll.push({ source: "pride", size: 12 });
  const { roll, dice } = await rollDice(toRoll);
  await showDice(roll);
  flags.dice = dice;
  flags.prided = true;
  flags.initialMishap = false;
  const sum = rollSummary(flags);
  const update = { "system.pride.used": true };
  if (sum.successes === 0) {
    update["system.pride.lost"] = true;
    flags.notes.push(loc("TS.Roll.PrideLost"));
  }
  await actor.update(update);
  return rerender(message, flags);
}

/** After a push, spend an extra success on 1 Style. */
export async function successToStyle(message) {
  const flags = foundry.utils.deepClone(message.flags[SYSTEM_ID]);
  const actor = await fromUuid(flags.actorUuid);
  if (!actor?.isOwner || !flags.pushed) return;
  if (rollSummary(flags).successes <= 1) return;
  const got = await actor.addStyle(1);
  if (!got) return;
  flags.converted = (flags.converted ?? 0) + 1;
  return rerender(message, flags);
}

/** Initial mishap: take the attribute's Condition, or lower a used item's reliability instead. */
export async function resolveMishap(message, { gear = false } = {}) {
  const flags = foundry.utils.deepClone(message.flags[SYSTEM_ID]);
  const actor = await fromUuid(flags.actorUuid);
  if (!actor?.isOwner || flags.applied?.mishap) return;
  if (gear) {
    const item = usedGear(actor, flags)[0];
    if (!item) return;
    await item.update({ "system.accuracy": stepDown(item.system.accuracy) });
    flags.notes.push(loc("TS.Push.GearDamaged", { name: item.name }));
  } else {
    const took = await actor.gainCondition(flags.attributeKey);
    const cond = loc(`TS.Condition.${ATTRIBUTES[flags.attributeKey].condition}`);
    flags.notes.push(took ? loc("TS.Roll.MishapCondition", { name: cond }) : loc("TS.Roll.MishapConditionHeld", { name: cond }));
  }
  flags.applied = { ...flags.applied, mishap: true };
  return rerender(message, flags);
}

/* -------------------------------------------- */
/*  Armor and checks                            */
/* -------------------------------------------- */

/**
 * Armor roll against incoming damage: two dice of the rating. Degrades the item if damage gets through.
 * @returns {{damage:number, blocked:number, degrade:number}}
 */
export async function rollArmor({ actor, armor = null, rating = 0, damage, silent = false }) {
  const size = armor ? armor.system.rating : rating;
  if (!size) return { damage, blocked: 0, degrade: 0 };
  const { roll, dice } = await rollDice([{ source: "armor", size }, { source: "armor", size }]);
  const res = armorResult(damage, dice.map(d => d.result));
  if (res.degrade) {
    let next = size;
    for (let i = 0; i < res.degrade; i++) next = stepDown(next);
    if (armor) await armor.update({ "system.rating": next });
    else if (actor?.type === "npc" || actor?.type === "vehicle") await actor.update({ "system.armor": next });
  }
  if (silent) await showDice(roll);
  else {
    await postCard({
      title: armor?.name ?? loc("TS.Armor.Label"), subtitle: actor?.name ?? "",
      dice: dice.map(d => ({ ...d, success: successesFor(d.result) > 0, bane: d.result === 1, label: loc("TS.Dice.armor") })),
      outcome: res.damage ? "failure" : "success",
      outcomeLabel: loc("TS.Armor.Result", { n: res.damage }),
      lines: [loc("TS.Damage.ArmorBlocked", { n: res.blocked }), res.degrade ? loc("TS.Damage.ArmorDegraded", { n: res.degrade }) : ""].filter(Boolean)
    }, { actor, roll, flags: { type: "armor" } });
  }
  return res;
}

/** Credit, ammo and reliability checks: roll two dice of the rating; each 1 steps it down. */
export async function rollCheck({ actor, size, label, apply }) {
  if (!size) return ui.notifications.warn(loc("TS.Check.Empty"));
  const { roll, dice } = await rollDice([{ source: "check", size }, { source: "check", size }]);
  const next = checkAfter(size, dice.map(d => d.result));
  if (next !== size && apply) await apply(next);
  await postCard({
    title: label, subtitle: actor?.name ?? "",
    dice: dice.map(d => ({ ...d, bane: d.result === 1, label: loc("TS.Dice.check") })),
    outcome: next === size ? "success" : "failure",
    outcomeLabel: next === size ? loc("TS.Check.Holds", { die: `D${size}` }) : next ? loc("TS.Check.Drops", { die: `D${next}` }) : loc("TS.Check.Out")
  }, { actor, roll, flags: { type: "check" } });
  return next;
}

/** Credit check: counts against the session allowance. */
export async function creditCheck(actor) {
  const sys = actor.system;
  if (!sys.cred.value) return ui.notifications.warn(loc("TS.Cred.Out"));
  if (sys.cred.checksLeft <= 0) ui.notifications.warn(loc("TS.Cred.NoChecks"));
  await actor.update({ "system.cred.checksUsed": sys.cred.checksUsed + 1 });
  return rollCheck({ actor, size: sys.cred.value, label: loc("TS.Cred.Check"), apply: v => actor.update({ "system.cred.value": v }) });
}

/* -------------------------------------------- */
/*  Critical injuries                           */
/* -------------------------------------------- */

/**
 * Roll a critical injury. Physical crits roll a D6 hit location first. If a world RollTable is
 * named "<prefix>: <Location>" (or "<prefix>: Mental" for trauma), it is drawn; otherwise the card
 * just reports the location so the Referee can use the book's table.
 */
export async function rollCritical(actor, kind = "physical", location = "") {
  const prefix = game.settings.get(SYSTEM_ID, "critTablePrefix") || "Crit";
  let lines = [];
  let roll = null;
  if (kind === "physical" && !location) {
    roll = await new TSRoll("1d6").evaluate();
    location = HIT_LOCATIONS.find(h => roll.total >= h.min && roll.total <= h.max)?.key ?? "torso";
    lines.push(loc("TS.Crit.Location", { n: roll.total, name: loc(`TS.Location.${location}`) }));
  }
  const tableName = `${prefix}: ${kind === "physical" ? loc(`TS.Location.${location}`) : loc(`TS.Crit.Kind.${kind}`)}`;
  const table = game.tables?.getName(tableName);
  await postCard({
    title: loc(kind === "physical" ? "TS.Crit.Title" : "TS.Crit.TraumaTitle"), subtitle: actor?.name ?? "",
    outcome: "failure", total: roll?.total, outcomeLabel: kind === "physical" ? loc(`TS.Location.${location}`) : "",
    lines: [...lines, table ? "" : loc("TS.Crit.NoTable", { name: tableName })].filter(Boolean)
  }, { actor, roll, flags: { type: "crit" } });
  if (table) await table.draw();
  return { location, table };
}
