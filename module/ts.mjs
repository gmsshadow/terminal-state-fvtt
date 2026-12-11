/**
 * Terminal State for Foundry VTT: a dedicated Year Zero Engine system for TRMNL.ST8.
 */
import { TS, SYSTEM_ID } from "./config.mjs";
import { CharacterData, NpcData, VehicleData } from "./data/actors.mjs";
import { TalentData, AugmentData, WeaponData, ArmorData, GearData, AppData, ContactData, InjuryData } from "./data/items.mjs";
import { TSActor } from "./documents/actor.mjs";
import { TSItem } from "./documents/item.mjs";
import { TSCombat } from "./combat.mjs";
import { CharacterSheet } from "./sheets/character-sheet.mjs";
import { NpcSheet } from "./sheets/npc-sheet.mjs";
import { VehicleSheet } from "./sheets/vehicle-sheet.mjs";
import { TSItemSheet } from "./sheets/item-sheet.mjs";
import { registerHandlebarsHelpers, preloadTemplates } from "./helpers/handlebars.mjs";
import { registerSettings } from "./settings.mjs";
import { onRenderChatMessage } from "./chat.mjs";
import { getEdge, setEdge, addEdge, registerEdgeSocket } from "./helpers/edge.mjs";
import * as rolls from "./dice/rolls.mjs";
import * as math from "./dice/math.mjs";
import { RollDialog } from "./apps/roll-dialog.mjs";
import { EdgeTracker } from "./apps/edge-tracker.mjs";
import { CharacterCreator, openCharacterCreator, loadCreationData } from "./apps/character-creator.mjs";
import * as chargen from "./helpers/chargen.mjs";

Hooks.once("init", () => {
  console.log(`${SYSTEM_ID} | Initialising Terminal State`);
  CONFIG.TS = TS;

  CONFIG.Actor.dataModels = { character: CharacterData, npc: NpcData, vehicle: VehicleData };
  CONFIG.Item.dataModels = {
    talent: TalentData, augment: AugmentData, weapon: WeaponData, armor: ArmorData,
    gear: GearData, app: AppData, contact: ContactData, injury: InjuryData
  };
  CONFIG.Actor.documentClass = TSActor;
  CONFIG.Item.documentClass = TSItem;
  CONFIG.Combat.documentClass = TSCombat;
  CONFIG.Dice.rolls.push(rolls.TSRoll);
  // D10 initiative, ties go to the higher Flex.
  CONFIG.Combat.initiative = { formula: "1d10 + @tiebreak", decimals: 2 };

  CONFIG.Actor.trackableAttributes = {
    character: { bar: ["health", "resolve", "firewall"], value: ["style.value"] },
    npc: { bar: ["health", "resolve", "firewall"], value: [] },
    vehicle: { bar: ["hull"], value: [] }
  };

  const { Actors, Items } = foundry.documents.collections;
  Actors.registerSheet(SYSTEM_ID, CharacterSheet, { types: ["character"], makeDefault: true, label: "TS.Sheet.Character" });
  Actors.registerSheet(SYSTEM_ID, NpcSheet, { types: ["npc"], makeDefault: true, label: "TS.Sheet.NPC" });
  Actors.registerSheet(SYSTEM_ID, VehicleSheet, { types: ["vehicle"], makeDefault: true, label: "TS.Sheet.Vehicle" });
  Items.registerSheet(SYSTEM_ID, TSItemSheet, { makeDefault: true, label: "TS.Sheet.Item" });

  registerSettings();
  registerHandlebarsHelpers();
  preloadTemplates();

  game.terminalState = {
    config: TS,
    rolls,
    math,
    edge: { get: getEdge, set: setEdge, add: addEdge },
    apps: { RollDialog, EdgeTracker, CharacterCreator },
    chargen: { ...chargen, loadCreationData },
    openEdge: () => new EdgeTracker().render(true),
    /** Open the guided character creator (optionally for an existing character). */
    createCharacter: (actor = null) => openCharacterCreator(actor),
    /** Macro helper: roll a skill for the selected token's actor. */
    rollSkill: (skillKey, actor = null) => {
      actor ??= canvas?.tokens?.controlled[0]?.actor ?? game.user.character;
      if (!actor) return ui.notifications.warn(game.i18n.localize("TS.Roll.NoActor"));
      return new RollDialog(actor, { skillKey }).render(true);
    }
  };
});

Hooks.once("ready", () => {
  registerEdgeSocket();
});

Hooks.on("renderChatMessageHTML", onRenderChatMessage);

Hooks.on("renderActorDirectory", (app, html) => {
  const root = html instanceof HTMLElement ? html : html[0];
  const footer = root?.querySelector(".directory-footer") ?? root?.querySelector(".header-actions");
  if (!footer || footer.querySelector("[data-ts-edge]")) return;
  const makeButton = (key, icon, label, onClick) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset[key] = "1";
    button.innerHTML = `<i class="${icon}"></i> ${game.i18n.localize(label)}`;
    button.addEventListener("click", ev => {
      ev.preventDefault();
      onClick();
    });
    return button;
  };
  if (game.user.can("ACTOR_CREATE")) {
    footer.append(makeButton("tsCreate", "fa-solid fa-user-plus", "TS.Create.Open", () => openCharacterCreator()));
  }
  footer.append(makeButton("tsEdge", "fa-solid fa-bolt", "TS.Edge.Title", () => game.terminalState.openEdge()));
});
