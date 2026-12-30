import { structureDisplayName, structureRequiresClientPlacement, structureSkipsSettledRequirement, type BuildableStructureType } from "@border-empires/shared";
import { queuedDevelopmentActionExists } from "../client-development-queue/client-development-queue.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/**
 * How long a garrison + build may look garrison-less before it is dropped.
 * Local garrison progress has ordinary short gaps: a PLAYER_UPDATE built before
 * the sim handled the SETTLE replaces settleProgressByTile without it, and an
 * unconfirmed garrison is cleared 15s past its end (SETTLEMENT_CONFIRM_STALE_MS).
 * The next update restores it, so only a gap outlasting both is a lost garrison.
 */
export const AUTO_BUILD_ORPHAN_GRACE_MS = 30_000;

type AutoBuildDeps = {
  pushFeed?: (message: string, type?: "info", severity?: "warn") => void;
  now?: () => number;
};

/**
 * A garrison + build on own FRONTIER land with no garrison under way, queued or
 * about to be sent. A restart can drop the SETTLE (or its pending garrison) with
 * no rejection reaching this client, which left the tile on "Build already
 * queued": nothing started, no cancel was offered and every other build there
 * was refused.
 */
const looksOrphaned = (state: ClientState, targetKey: string, tile: Tile, structureType: BuildableStructureType): boolean =>
  tile.ownershipState === "FRONTIER" &&
  !structureSkipsSettledRequirement(structureType) &&
  !state.autoSettleTargets.has(targetKey) &&
  !state.settleProgressByTile.has(targetKey) &&
  !queuedDevelopmentActionExists(state, targetKey, "SETTLE");

// The server fires durable build continuations; client-placement structures still need a player-picked site.
export const processAutoBuilds = (state: ClientState, trigger: (type: BuildableStructureType, tile: Tile) => void, deps: AutoBuildDeps = {}): void => {
  const now = (deps.now ?? Date.now)();
  for (const targetKey of [...state.autoBuildOrphanedSince.keys()]) {
    if (!state.autoBuildTargets.has(targetKey)) state.autoBuildOrphanedSince.delete(targetKey);
  }
  for (const [targetKey, structureType] of [...state.autoBuildTargets]) {
    const tile = state.tiles.get(targetKey);
    if (!tile || tile.ownerId !== state.me || tile.optimisticPending) continue;
    if (looksOrphaned(state, targetKey, tile, structureType)) {
      const since = state.autoBuildOrphanedSince.get(targetKey);
      if (since === undefined) state.autoBuildOrphanedSince.set(targetKey, now);
      else if (now - since >= AUTO_BUILD_ORPHAN_GRACE_MS) {
        state.autoBuildTargets.delete(targetKey);
        state.autoBuildOrphanedSince.delete(targetKey);
        // The server keeps its own order and may still carry it out: "dropped" was wrong for a Relay Beacon that stood
        // there a moment later (playtest 2026-12-30, pt-grandparent).
        if (!tile.economicStructure && !tile.fort && !tile.observatory) deps.pushFeed?.(`No word yet on ${structureDisplayName(structureType)} at (${tile.x}, ${tile.y}). Tap the tile to check it.`, "info", "warn");
      }
      continue;
    }
    state.autoBuildOrphanedSince.delete(targetKey);
    if (!structureSkipsSettledRequirement(structureType) && tile.ownershipState !== "SETTLED") continue;
    state.autoBuildTargets.delete(targetKey);
    if (structureRequiresClientPlacement(structureType)) trigger(structureType, tile);
  }
};
