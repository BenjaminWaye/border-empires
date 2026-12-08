import type { DomainTileState } from "@border-empires/game-domain";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { isAlliedFlagSupply } from "./allied-flag-supply.js";

export type AlliedFlagSupplySyncContext = {
  /** Re-runs encirclement for `playerId` around `changedKeys` (runtime-encirclement-application.ts). */
  applyEncirclement: (changedKeys: string[], playerId: string, commandId: string) => void;
};

type PendingRecheck = { keys: string[]; commandId: string };

const tileKeyOf = (tile: DomainTileState): string => simulationTileKey(tile.x, tile.y);
// A re-check can release tiles that carried an ally's flag, queuing that ally
// in turn; flags only ever disappear, so this ends, but cap it like the
// landmark sync does.
const MAX_DRAIN_PASSES = 64;

/**
 * A player's flag on an ally's land supplies their adjacent frontier
 * (allied-flag-supply.ts). When such a flag goes away -- sent home, swept off
 * ground that is no longer allied, captured with the tile -- nothing else
 * re-checks the flag owner's frontier, because the tile write belongs to the
 * land's owner. Runtime wraps each tile write in `write`; `record` notes a
 * lost allied-ground flag, and the re-check runs once the outermost write has
 * finished, since encirclement itself rewrites tiles.
 */
export const createAlliedFlagSupplySync = (ctx: AlliedFlagSupplySyncContext) => {
  let depth = 0;
  let draining = false;
  const pending = new Map<string, PendingRecheck>(); // flag owner -> lost flag tiles; bounded by flags lost in one write

  const record = (previous: DomainTileState | undefined, tile: DomainTileState, commandId: string): void => {
    const flagOwnerId = previous?.muster?.ownerId;
    if (!previous || !flagOwnerId || !isAlliedFlagSupply(previous, flagOwnerId)) return;
    if (isAlliedFlagSupply(tile, flagOwnerId)) return;
    const entry = pending.get(flagOwnerId);
    if (entry) entry.keys.push(tileKeyOf(tile));
    else pending.set(flagOwnerId, { keys: [tileKeyOf(tile)], commandId });
  };

  const drain = (): void => {
    if (draining) return;
    draining = true;
    try {
      for (let pass = 0; pending.size > 0; pass += 1) {
        if (pass >= MAX_DRAIN_PASSES) {
          console.warn(JSON.stringify({ event: "allied_flag_supply_drain_capped", pending: pending.size }));
          pending.clear();
          break;
        }
        const [playerId, entry] = pending.entries().next().value as [string, PendingRecheck];
        pending.delete(playerId);
        ctx.applyEncirclement(entry.keys, playerId, entry.commandId);
      }
    } finally {
      draining = false;
    }
  };

  /** Runs one tile write; the outermost write re-checks the supply lost with allied-ground flags. */
  const write = (apply: () => void): void => {
    depth += 1;
    try {
      apply();
    } finally {
      depth -= 1;
    }
    if (depth === 0) drain();
  };

  return { write, record };
};
