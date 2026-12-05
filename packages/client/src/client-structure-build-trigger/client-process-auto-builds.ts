import { structureRequiresClientPlacement, structureSkipsSettledRequirement, type BuildableStructureType } from "@border-empires/shared";
import { queuedDevelopmentActionExists } from "../client-development-queue/client-development-queue.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/**
 * A garrison + build on own FRONTIER land whose garrison is gone: not under
 * way, not queued, not about to be sent. A restart can drop the SETTLE (or its
 * pending garrison) without any rejection reaching this client, which left the
 * tile on "Build already queued" for good, with no cancel shown and every
 * other build on it refused.
 */
const isOrphanedFrontierBuild = (state: ClientState, targetKey: string, tile: Tile, structureType: BuildableStructureType): boolean =>
  tile.ownershipState === "FRONTIER" &&
  !structureSkipsSettledRequirement(structureType) &&
  !state.autoSettleTargets.has(targetKey) &&
  !state.settleProgressByTile.has(targetKey) &&
  !queuedDevelopmentActionExists(state, targetKey, "SETTLE");

// The server fires durable build continuations; client-placement structures still need a player-picked site.
export const processAutoBuilds = (state: ClientState, trigger: (type: BuildableStructureType, tile: Tile) => void): void => {
  for (const [targetKey, structureType] of [...state.autoBuildTargets]) {
    const tile = state.tiles.get(targetKey);
    if (!tile || tile.ownerId !== state.me || tile.optimisticPending) continue;
    if (isOrphanedFrontierBuild(state, targetKey, tile, structureType)) {
      state.autoBuildTargets.delete(targetKey);
      continue;
    }
    if (!structureSkipsSettledRequirement(structureType) && tile.ownershipState !== "SETTLED") continue;
    state.autoBuildTargets.delete(targetKey);
    if (structureRequiresClientPlacement(structureType)) trigger(structureType, tile);
  }
};
