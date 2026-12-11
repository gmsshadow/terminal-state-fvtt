import { SYSTEM_ID } from "./config.mjs";

export function registerSettings() {
  game.settings.register(SYSTEM_ID, "edge", {
    name: "TS.Settings.Edge",
    scope: "world",
    config: false,
    type: Number,
    default: 0,
    onChange: () => {
      for (const app of foundry.applications.instances.values()) if (app.constructor.name === "EdgeTracker") app.render();
    }
  });
  game.settings.register(SYSTEM_ID, "critTablePrefix", {
    name: "TS.Settings.CritTablePrefix.Name",
    hint: "TS.Settings.CritTablePrefix.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "Crit"
  });
  game.settings.register(SYSTEM_ID, "autoArmor", {
    name: "TS.Settings.AutoArmor.Name",
    hint: "TS.Settings.AutoArmor.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
}
