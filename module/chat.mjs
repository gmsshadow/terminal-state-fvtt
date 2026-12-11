/**
 * Chat card buttons. Cards carry their context in message flags; buttons carry small extras in data attributes.
 */
import { SYSTEM_ID } from "./config.mjs";
import { pushRoll, invokePride, successToStyle, resolveMishap, rollCritical } from "./dice/rolls.mjs";

export function onRenderChatMessage(message, html) {
  const flags = message.flags?.[SYSTEM_ID];
  if (!flags) return;
  for (const btn of html.querySelectorAll("[data-ts-action]")) {
    if (btn.dataset.gm && !game.user.isGM) {
      btn.remove();
      continue;
    }
    btn.addEventListener("click", ev => {
      ev.preventDefault();
      btn.disabled = true;
      onCardButton(message, btn)
        .catch(err => {
          console.error(err);
          ui.notifications.error(err.message);
        })
        .finally(() => { btn.disabled = false; });
    });
  }
}

async function onCardButton(message, btn) {
  const flags = message.flags[SYSTEM_ID];
  switch (btn.dataset.tsAction) {
    case "push": return pushRoll(message);
    case "pride": return invokePride(message);
    case "toStyle": return successToStyle(message);
    case "mishapCondition": return resolveMishap(message);
    case "mishapGear": return resolveMishap(message, { gear: true });
    case "applyDamage": {
      const targets = targetActors();
      if (!targets.length) return ui.notifications.warn(game.i18n.localize("TS.Roll.NoTarget"));
      const source = flags.label ? `${flags.label}` : "";
      for (const t of targets) {
        if (!t.isOwner) continue;
        await t.applyDamage({ amount: Number(btn.dataset.amount), crit: btn.dataset.crit === "1", armor: game.settings.get(SYSTEM_ID, "autoArmor"), source });
      }
      return;
    }
    case "rollCrit": {
      const actor = flags.actorUuid ? await fromUuid(flags.actorUuid) : null;
      return rollCritical(actor, btn.dataset.kind || "physical");
    }
  }
}

/** Targeted tokens' actors, else controlled tokens. */
export function targetActors() {
  const targeted = [...(game.user.targets ?? [])].map(t => t.actor).filter(a => a);
  if (targeted.length) return targeted;
  return canvas?.tokens?.controlled?.map(t => t.actor).filter(a => a) ?? [];
}
