/**
 * The Referee's Edge pool: a world setting. Players can't write world settings, so a player's
 * client asks the active GM over the system socket. Edge grows by whatever Style the players spend.
 */
import { SYSTEM_ID } from "../config.mjs";

export function getEdge() {
  return Number(game.settings.get(SYSTEM_ID, "edge")) || 0;
}

export async function setEdge(value) {
  const v = Math.max(0, Math.floor(value));
  if (game.user.isGM) return game.settings.set(SYSTEM_ID, "edge", v);
  game.socket.emit(`system.${SYSTEM_ID}`, { action: "edge", value: v });
}

export async function addEdge(n) {
  if (!n) return;
  if (game.user.isGM) return setEdge(getEdge() + n);
  game.socket.emit(`system.${SYSTEM_ID}`, { action: "edgeAdd", n });
}

export function registerEdgeSocket() {
  game.socket.on(`system.${SYSTEM_ID}`, data => {
    if (!game.user.isGM || game.users.activeGM?.id !== game.user.id) return;
    if (data?.action === "edge") setEdge(data.value);
    else if (data?.action === "edgeAdd") setEdge(getEdge() + (Number(data.n) || 0));
  });
}
