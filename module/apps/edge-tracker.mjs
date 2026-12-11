/**
 * The Referee's Edge pool, plus the "new session" and "new scenario" resets for every PC.
 */
import { TEMPLATES } from "../config.mjs";
import { getEdge, setEdge } from "../helpers/edge.mjs";

const { ApplicationV2, HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;

export class EdgeTracker extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "ts-edge",
    classes: ["themed", "theme-light", "ts", "ts-edge"],
    window: { title: "TS.Edge.Title", icon: "fa-solid fa-bolt", resizable: false },
    position: { width: 300, height: "auto" },
    actions: {
      edge: EdgeTracker.#onEdge,
      newSession: EdgeTracker.#onNewSession,
      newScenario: EdgeTracker.#onNewScenario
    }
  };

  static PARTS = { body: { template: `${TEMPLATES}/apps/edge.hbs` } };

  async _prepareContext() {
    return { edge: getEdge(), isGM: game.user.isGM };
  }

  static #onEdge(event, target) {
    if (!game.user.isGM) return;
    return setEdge(getEdge() + Number(target.dataset.delta));
  }

  static async #onNewSession() {
    if (!game.user.isGM) return;
    const ok = await DialogV2.confirm({ window: { title: "TS.Edge.NewSession" }, content: `<p>${game.i18n.localize("TS.Edge.NewSessionHint")}</p>`, classes: ["themed", "theme-light", "ts"] });
    if (!ok) return;
    for (const a of game.actors.filter(a => a.type === "character")) await a.newSession();
    await setEdge(0);
    ui.notifications.info(game.i18n.localize("TS.Edge.SessionDone"));
  }

  static async #onNewScenario() {
    if (!game.user.isGM) return;
    const ok = await DialogV2.confirm({ window: { title: "TS.Edge.NewScenario" }, content: `<p>${game.i18n.localize("TS.Edge.NewScenarioHint")}</p>`, classes: ["themed", "theme-light", "ts"] });
    if (!ok) return;
    for (const a of game.actors.filter(a => a.type === "character")) await a.newScenario();
    ui.notifications.info(game.i18n.localize("TS.Edge.ScenarioDone"));
  }
}
