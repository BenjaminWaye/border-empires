// A House under truce that stands at the player's border, for the Regiments page. Its land is no target and it is no
// nearest rival, so the page said "No enemy in reach" with that House one tile from the army's flag and 41 minutes of
// truce left; the player sent the army home (six-player playtest round 22, pt-oldphone).
import type { ClientState } from "../client-state/client-state.js";
import { truceTimeLeftLabel } from "../client-truce-ending/client-truce-ending.js";

/** Land this close counts as at the border. */
const BORDER_TILES = 2;

export type TrucedNeighbour = { name: string; x: number; y: number; line: string };

type NeighbourState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "activeTruces" | "playerNames">>;

/** The one whose truce ends first. Looks over the known tiles once, and only while a truce holds. */
export const trucedNeighbour = (state: NeighbourState, nowMs: number): TrucedNeighbour | undefined => {
  const truces = (state.activeTruces ?? []).filter((truce) => truce.endsAt > nowMs).sort((a, b) => a.endsAt - b.endsAt);
  if (truces.length === 0) return undefined;
  const at = new Map<string, { x: number; y: number }>();
  for (const tile of state.tiles.values()) {
    if (!tile.ownerId || at.has(tile.ownerId) || !truces.some((truce) => truce.otherPlayerId === tile.ownerId)) continue;
    if (bordersOwnLand(state, tile)) at.set(tile.ownerId, { x: tile.x, y: tile.y });
    if (at.has(truces[0]!.otherPlayerId)) break;
  }
  const truce = truces.find((entry) => at.has(entry.otherPlayerId));
  if (!truce) return undefined;
  const name = state.playerNames?.get(truce.otherPlayerId) ?? truce.otherPlayerName;
  return { name, ...at.get(truce.otherPlayerId)!, line: `At your border · truce, ${truceTimeLeftLabel(truce.endsAt, nowMs)}` };
};

const bordersOwnLand = (state: NeighbourState, tile: { x: number; y: number }): boolean => {
  for (let dy = -BORDER_TILES; dy <= BORDER_TILES; dy += 1) {
    for (let dx = -BORDER_TILES; dx <= BORDER_TILES; dx += 1) {
      if (state.tiles.get(`${tile.x + dx},${tile.y + dy}`)?.ownerId === state.me) return true;
    }
  }
  return false;
};
