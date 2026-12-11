import { TEMPLATES } from "../config.mjs";

export function registerHandlebarsHelpers() {
  const H = Handlebars;
  H.registerHelper("tsInc", n => Number(n) + 1);
  /** {{{tsOptions list selected "valueKey" "labelKey"}}} */
  H.registerHelper("tsOptions", (list, selected, valueKey, labelKey) => {
    const vk = typeof valueKey === "string" ? valueKey : "key";
    const lk = typeof labelKey === "string" ? labelKey : "label";
    const esc = H.escapeExpression;
    return new H.SafeString((list ?? []).map(o => {
      const v = o[vk];
      const sel = String(v) === String(selected) ? " selected" : "";
      return `<option value="${esc(v)}"${sel}>${esc(o[lk])}</option>`;
    }).join(""));
  });
  const fallback = {
    eq: (a, b) => a === b,
    ne: (a, b) => a !== b,
    gt: (a, b) => a > b,
    not: a => !a,
    and: (...args) => args.slice(0, -1).every(Boolean),
    or: (...args) => args.slice(0, -1).some(Boolean)
  };
  for (const [name, fn] of Object.entries(fallback)) if (!H.helpers[name]) H.registerHelper(name, fn);
}

export const TEMPLATE_PATHS = [
  "actor/tabs", "actor/character-header", "actor/stats", "actor/kit", "actor/network", "actor/background",
  "actor/npc-sheet", "actor/vehicle-sheet", "actor/parts/attributes", "actor/parts/tracks", "actor/parts/weapons",
  "item/header", "item/body", "apps/roll-dialog", "apps/edge", "apps/character-creator", "chat/card"
];

export async function preloadTemplates() {
  const paths = Object.fromEntries(TEMPLATE_PATHS.map(p => [p.startsWith("actor/parts/") ? `ts.${p.split("/").at(-1)}` : `${TEMPLATES}/${p}.hbs`, `${TEMPLATES}/${p}.hbs`]));
  return foundry.applications.handlebars.loadTemplates(paths);
}
