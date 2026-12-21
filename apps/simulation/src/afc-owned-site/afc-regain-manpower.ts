import type { DomainTileState } from "@border-empires/game-domain";
import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";
import {
  applyManpowerRegenForPlayer,
  playerManpowerCap,
  settleResourceNetworkOwnersBeforeTileChange,
  type RuntimeManpowerEconomyContext
} from "../runtime/runtime-manpower-economy.js";
import type { RuntimePlayer } from "../runtime-types.js";

/** The House a tile gives an operational AFC: the same test as PlayerRuntimeSummary.ownedAfcTileKeys. */
const operationalAfcOwner = (tile: DomainTileState | undefined): string | undefined =>
  tile?.ownerId && tile.ownershipState === "SETTLED" && tile.afc?.ownerId === tile.ownerId && tile.afc.status === "active" ? tile.ownerId : undefined;

/** The player this write gives back its first operational AFC, if any (an AFC adds the baseline once per House). */
function playerRegainingAfc(ctx: RuntimeManpowerEconomyContext, previous: DomainTileState | undefined, next: DomainTileState): RuntimePlayer | undefined {
  const ownerId = operationalAfcOwner(next);
  if (!ownerId || ownerId.startsWith("barbarian-") || operationalAfcOwner(previous) === ownerId) return undefined;
  if (ctx.summaryForPlayer(ownerId).ownedAfcTileKeys.size > 0) return undefined;
  const player = ctx.players?.get(ownerId);
  // A pool or snapshot not yet settled is set from the cap by the next settle anyway.
  if (!player || !Number.isFinite(player.manpower) || !Number.isFinite(player.manpowerCapSnapshot) || !Number.isFinite(player.manpowerUpdatedAt)) return undefined;
  return player;
}

/** Runs after the tile write's summary update; undefined when the write regains no AFC. */
export type AfcRegainFinish = (() => void) | undefined;

/**
 * Settles manpower before a tile write, while the economy caches and the player summary still
 * describe the world before it: resource-network owners at the old rate (their bonuses may
 * change), and a House this write gives back its first operational AFC. The economy adds any
 * cap increase to the pool on the next settle (refreshManpowerOnlyForPlayer), which is right
 * for a new town but let a player who lost the last AFC refill +870 at once by landing a
 * replacement, calling one down, or garrisoning a captured AFC (Playtest Run 7, PR 7). Every
 * way of regaining an AFC writes its tile through here: its regen so far is settled at the old
 * rate and cap, and the returned finish (run after the summary update) moves the snapshot to
 * the new cap, so the next settle adds nothing for the AFC and its rate applies from now on.
 */
export function settleManpowerBeforeTileWrite(
  ctx: RuntimeManpowerEconomyContext,
  previous: DomainTileState | undefined,
  next: DomainTileState
): AfcRegainFinish {
  settleResourceNetworkOwnersBeforeTileChange(ctx, previous, next);
  const player = playerRegainingAfc(ctx, previous, next);
  if (!player) return undefined;
  applyManpowerRegenForPlayer(ctx, player, ctx.now());
  return () => {
    player.manpowerCapSnapshot = playerManpowerCap(ctx, player);
    afcCampaignGuardCounters.regainManpowerHolds += 1;
  };
}

/** The tile write's summary update, then the AFC regain's snapshot move (settleManpowerBeforeTileWrite). */
export function applySummaryThenAfcRegain(finish: AfcRegainFinish, applySummary: () => void): void {
  applySummary();
  finish?.();
}
