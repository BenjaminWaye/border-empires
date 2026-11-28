// A march that ended because its target can never be reached (MusterState.marchStopped, set by the simulation's
// endMarch). Read by the March Attack rows (client-march-attack-actions.ts) and the guide's camp chapter
// (tutorial-guide-camp-input.ts) so neither offers the same march again for a while (round 2, pt-oldphone).
import type { ClientState } from "../client-state/client-state.js";

/** How long a stopped march keeps the same target from being offered again (the map may have changed since). */
export const MARCH_STOPPED_MEMORY_MS = 30 * 60_000;

/** One of the player's flags whose march on `target` stopped for want of a route, recently; else undefined. */
export const marchStoppedFlagFor = (
  state: Pick<ClientState, "tiles" | "me">,
  target: { x: number; y: number },
  nowMs = Date.now()
): { x: number; y: number } | undefined => {
  for (const tile of state.tiles.values()) {
    const stopped = tile.muster?.ownerId === state.me ? tile.muster.marchStopped : undefined;
    if (stopped && stopped.x === target.x && stopped.y === target.y && nowMs - stopped.at < MARCH_STOPPED_MEMORY_MS) return { x: tile.x, y: tile.y };
  }
  return undefined;
};
