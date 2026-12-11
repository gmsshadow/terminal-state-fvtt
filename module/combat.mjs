/**
 * Initiative: each combatant rolls a D10 once per fight; higher acts first; ties go to the higher Flex
 * (encoded as a hundredths tie-breaker in the formula). Shown rounded down on the tracker.
 */
export class TSCombat extends Combat {}

Hooks.on("renderCombatTracker", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  for (const el of root?.querySelectorAll(".token-initiative .initiative") ?? []) {
    const n = Number(el.textContent);
    if (Number.isFinite(n) && el.textContent.includes(".")) {
      el.dataset.tooltip = el.textContent;
      el.textContent = String(Math.floor(n));
    }
  }
});
