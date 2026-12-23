// Which Palisade an AI House takes down to free its FOOD slot.
//
// A Palisade occupies a FOOD slot for as long as it stands, and AIs only ever
// added them: on staging (2026-12-23) 1,105 of them held 23% of all AI FOOD
// demand, half touching no rival, while the same AIs had switched off 791 of
// 1,010 Manufactories for want of FOOD (docs/ai-conquest-plan.md Phase 1b).
// So once FOOD is full, a Palisade the front has left behind goes before any
// working building is switched off. It can't be switched off like a building,
// so it is removed (REMOVE_STRUCTURE: free, 30s, one development slot).
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

import type { AutomationPlannerTile } from "../automation-command-planner-types.js";

/**
 * No other owner's land may lie within this many tiles. Palisades are only
 * built touching a rival, so the gap keeps the AI from removing one and
 * building it again.
 */
export const PALISADE_REMOVAL_CLEARANCE = 3;

/** `removing`: one is already coming down, so its slot is on the way and nothing else need be given up. */
export type PalisadeRemoval = { kind: "remove"; x: number; y: number } | { kind: "removing" };

const farFromOthers = <TTile extends AutomationPlannerTile>(tile: TTile, playerId: string, tilesByKey: ReadonlyMap<string, TTile>): boolean => {
  for (let dy = -PALISADE_REMOVAL_CLEARANCE; dy <= PALISADE_REMOVAL_CLEARANCE; dy += 1) {
    for (let dx = -PALISADE_REMOVAL_CLEARANCE; dx <= PALISADE_REMOVAL_CLEARANCE; dx += 1) {
      const near = tilesByKey.get(`${wrapX(tile.x + dx, WORLD_WIDTH)},${wrapY(tile.y + dy, WORLD_HEIGHT)}`);
      // A tile missing from the view is unknown: keep the Palisade. A House at
      // peace counts too, since peace runs out.
      if (!near || (near.ownerId && near.ownerId !== playerId)) return false;
    }
  }
  return true;
};

/**
 * The lowest x, then y, Palisade with no other owner nearby. Never one on a
 * town, dock or AFC, which are worth guarding behind the front too. One pass
 * over owned tiles, and only a better candidate pays for the neighbour scan.
 */
export const choosePalisadeRemoval = <TTile extends AutomationPlannerTile>(
  ownedTiles: readonly TTile[],
  playerId: string,
  tilesByKey: ReadonlyMap<string, TTile> | undefined
): PalisadeRemoval | undefined => {
  if (!tilesByKey) return undefined;
  let best: TTile | undefined;
  for (const tile of ownedTiles) {
    const fort = tile.fort;
    if (fort?.ownerId !== playerId || fort.variant !== "PALISADE") continue;
    if (fort.status === "removing") return { kind: "removing" };
    // "active" only: an upgrade under way is about to swap the FOOD slot for TITANIUM.
    if (fort.status !== "active" || tile.ownershipState !== "SETTLED") continue;
    if (tile.town || tile.dockId || tile.afc) continue;
    if (best && (tile.x > best.x || (tile.x === best.x && tile.y > best.y))) continue;
    if (farFromOthers(tile, playerId, tilesByKey)) best = tile;
  }
  return best ? { kind: "remove", x: best.x, y: best.y } : undefined;
};
