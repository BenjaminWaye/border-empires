import type { DomainTileState } from "@border-empires/game-domain";
import { afcCampaignGuardCounters } from "../afc-specializations/afc-diagnostics.js";
import { playerManpowerCap, type RuntimeManpowerEconomyContext } from "../runtime/runtime-manpower-economy.js";
import type { RuntimePlayer } from "../runtime-types.js";

/** The House a tile gives an operational AFC: the same test as PlayerRuntimeSummary.ownedAfcTileKeys. */
const operationalAfcOwner = (tile: DomainTileState | undefined): string | undefined =>
  tile?.ownerId && tile.ownershipState === "SETTLED" && tile.afc?.ownerId === tile.ownerId && tile.afc.status === "active" ? tile.ownerId : undefined;

/** The player this write gives back its first operational AFC, if any (an AFC adds the baseline once per House). */
function playerRegainingAfc(ctx: RuntimeManpowerEconomyContext, ownerId: string): RuntimePlayer | undefined {
  if (ctx.summaryForPlayer(ownerId).ownedAfcTileKeys.size > 0) return undefined;
  return ctx.players?.get(ownerId);
}

/**
 * Runs `applySummary` (the tile write's summary update) so that regaining an AFC raises the
 * manpower cap but not the pool. The economy adds any cap increase to the pool on the next
 * settle (refreshManpowerOnlyForPlayer), which is right for a new town but let a player who
 * lost the last AFC refill +870 at once by landing a replacement, calling one down, or
 * garrisoning a captured AFC (Playtest Run 7, PR 7). Every way of regaining an AFC writes its
 * tile through here, so the snapshot moves up by the same step as the cap and the next settle
 * adds nothing for it, while any other growth still pending since the last settle is kept.
 * The tile test runs first so an ordinary write builds no context; `contextFor` returns
 * undefined before boot hydration has settled manpower.
 */
export function withAfcRegainManpowerHold(
  contextFor: () => RuntimeManpowerEconomyContext | undefined,
  previous: DomainTileState | undefined,
  next: DomainTileState,
  applySummary: () => void
): void {
  const ownerId = operationalAfcOwner(next);
  const ctx = ownerId && !ownerId.startsWith("barbarian-") && operationalAfcOwner(previous) !== ownerId ? contextFor() : undefined;
  const player = ctx && ownerId ? playerRegainingAfc(ctx, ownerId) : undefined;
  const snapshot = player?.manpowerCapSnapshot;
  if (!ctx || !player || snapshot === undefined || !Number.isFinite(snapshot)) {
    applySummary();
    return;
  }
  const capBefore = playerManpowerCap(ctx, player);
  applySummary();
  const raised = playerManpowerCap(ctx, player) - capBefore;
  if (raised <= 0) return;
  player.manpowerCapSnapshot = snapshot + raised;
  afcCampaignGuardCounters.regainManpowerHolds += 1;
}
