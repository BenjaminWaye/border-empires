import { NETWORK_RESOURCES, RESOURCE_NETWORKS } from "@border-empires/shared";
import { economyRelevantTileFieldsChanged } from "../runtime-economy-cache-invalidation.js";
import { landingManpowerReserve, MANPOWER_EPSILON } from "@border-empires/shared";
import type { ManpowerBreakdown } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import type { RuntimePlayer } from "../runtime-types.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import type { ManpowerStructureBonus } from "../runtime-manpower-structure-bonus.js";
import { accrueManpower, effectiveManpowerAt as effectiveManpowerAtImpl, playerManpowerBreakdownFromSummary,
  playerManpowerCapFromSummary, playerManpowerRegenPerMinuteFromSummary } from "../runtime-manpower.js";
import { TITANIUM_LEVY_REGEN_FREEZE_KEY } from "../runtime-titanium-levy-command.js";
import { grantOverflowManpower, manpowerCeiling, settleWaystationManpowerOverflow } from "../runtime-manpower-ceiling.js";
import * as wonderEffects from "../runtime-natural-wonders.js";
import { AFC_LEVY_SOURCE_LABEL, afcAlliedLevyShare } from "../afc-specializations/afc-coalition.js";
import { multiplicativeEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";
import { noteAwayManpowerRefill } from "../welcome-back/welcome-back-ledger.js";

export interface RuntimeManpowerEconomyContext {
  players?: ReadonlyMap<string, RuntimePlayer>;
  now: () => number;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  cachedManpowerStructureBonusForPlayer: (player: RuntimePlayer) => ManpowerStructureBonus;
  wonderCacheByPlayer: Map<string, Set<string>>;
  getAbilityCooldownUntil: (playerId: string, abilityKey: string) => number;
  /** Active season's start time (undefined when not active or unknown) -- sizes the late-join landing reserve. */
  seasonStartedAt?: () => number | undefined;
  settlePassiveIncome?: (player: RuntimePlayer, nowMs: number) => void;
  applyEconomyAccrual: (player: RuntimePlayer, nowMs: number) => void;
  /** Coin/min each town short of biota is not earning (PlayerUpdateEconomySnapshot); the town screen shows it. */
  biotaMissingGoldPerMinuteByTown?: (player: RuntimePlayer) => Readonly<Record<string, number>> | undefined;
}

function baseManpowerCap(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  if (player.id === "barbarian-1") return Number.MAX_SAFE_INTEGER;
  const { ancillaryDepotCount, reserveLatticeNetworkAncillaryDepotCount, ancillaryFactoryCapacityBonusByTown, biotaTownSupply } = ctx.cachedManpowerStructureBonusForPlayer(player);
  return (
    playerManpowerCapFromSummary(ctx.summaryForPlayer(player.id), ancillaryFactoryCapacityBonusByTown ? 0 : ancillaryDepotCount, ancillaryFactoryCapacityBonusByTown ? 0 : reserveLatticeNetworkAncillaryDepotCount, ancillaryFactoryCapacityBonusByTown, biotaTownSupply) +
    (wonderEffects.playerHasWonderType(ctx.wonderCacheByPlayer, player.id, "CONSCRIPTION_ENGINE") ? 2000 : 0)
  );
}

function baseManpowerRegenPerMinute(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  // The Iron Levy (tech-tree redesign): a 2-hour empire-wide manpower
  // regen freeze after triggering the muster ability.
  if (ctx.getAbilityCooldownUntil(player.id, TITANIUM_LEVY_REGEN_FREEZE_KEY) > ctx.now()) return 0;
  const { neuralWorksNetworkAncillaryFactoryCount, ancillaryFactoryCount, censusDirectorateManpowerBuildingCount, biotaTownSupply } =
    ctx.cachedManpowerStructureBonusForPlayer(player);
  return playerManpowerRegenPerMinuteFromSummary(
    ctx.summaryForPlayer(player.id),
    neuralWorksNetworkAncillaryFactoryCount,
    ancillaryFactoryCount,
    censusDirectorateManpowerBuildingCount,
    player.galacticWonderManpowerRegenBonusPerMinute ?? 0,
    biotaTownSupply
  );
}

/** Allied Levies scales the player's own capacity, so it never reads (or recurses into) an ally's bonuses. */
function alliedLevyShare(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  return ctx.players ? afcAlliedLevyShare(player, ctx.players).share : 0;
}

export function playerManpowerCap(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  return baseManpowerCap(ctx, player) * (1 + alliedLevyShare(ctx, player));
}

export function playerManpowerRegenPerMinute(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  if (ctx.getAbilityCooldownUntil(player.id, TITANIUM_LEVY_REGEN_FREEZE_KEY) > ctx.now()) return 0;
  return baseManpowerRegenPerMinute(ctx, player) * (1 + alliedLevyShare(ctx, player));
}

export function playerLogisticsThroughputPerMinute(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): number {
  // Logistics throughput = same as manpower regen for now; tune later.
  return playerManpowerRegenPerMinute(ctx, player) * multiplicativeEffectForPlayer(player, "logisticsThroughputMult");
}

export function playerManpowerBreakdown(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): ManpowerBreakdown {
  const {
    ancillaryDepotCount,
    reserveLatticeNetworkAncillaryDepotCount,
    neuralWorksNetworkAncillaryFactoryCount,
    ancillaryFactoryCount,
    censusDirectorateManpowerBuildingCount,
    ancillaryFactoryCapacityBonusByTown,
    biotaTownSupply,
    biotaMissingCapByTown
  } = ctx.cachedManpowerStructureBonusForPlayer(player);
  const breakdown = playerManpowerBreakdownFromSummary(
    ctx.summaryForPlayer(player.id),
    ancillaryFactoryCapacityBonusByTown ? 0 : ancillaryDepotCount,
    ancillaryFactoryCapacityBonusByTown ? 0 : reserveLatticeNetworkAncillaryDepotCount,
    neuralWorksNetworkAncillaryFactoryCount,
    ancillaryFactoryCount,
    censusDirectorateManpowerBuildingCount,
    player.galacticWonderManpowerRegenBonusPerMinute ?? 0,
    ancillaryFactoryCapacityBonusByTown,
    biotaTownSupply
  );
  const levy = alliedLevyShare(ctx, player);
  if (biotaTownSupply && biotaTownSupply.size > 0) {
    // Only a short town has a figure, so the economy snapshot is read only then.
    const missingGold = biotaMissingCapByTown && biotaMissingCapByTown.size > 0 ? ctx.biotaMissingGoldPerMinuteByTown?.(player) : undefined;
    breakdown.biotaTowns = [...biotaTownSupply].map(([tileKey, supply]) => {
      // What the town screen says a short town is missing (client-hud-v2-town-biota.ts): the empire cap it would add, Allied Levies included.
      const cap = biotaMissingCapByTown?.get(tileKey);
      const gold = missingGold?.[tileKey];
      return { tileKey, ...supply, ...(cap ? { missingCap: Number((cap * (1 + levy)).toFixed(4)) } : {}), ...(gold ? { missingGoldPerMinute: gold } : {}) };
    });
  }
  if (levy > 0) {
    breakdown.cap.push({ label: AFC_LEVY_SOURCE_LABEL, amount: baseManpowerCap(ctx, player) * levy });
    breakdown.regen.push({ label: AFC_LEVY_SOURCE_LABEL, amount: ctx.getAbilityCooldownUntil(player.id, TITANIUM_LEVY_REGEN_FREEZE_KEY) > ctx.now() ? 0 : baseManpowerRegenPerMinute(ctx, player) * levy });
  }
  return breakdown;
}

export function effectiveManpowerAtForPlayer(
  ctx: RuntimeManpowerEconomyContext,
  player: RuntimePlayer,
  nowMs: number
): number {
  const cap = playerManpowerCap(ctx, player);
  return effectiveManpowerAtImpl(player, cap, playerManpowerRegenPerMinute(ctx, player), nowMs);
}

export function applyManpowerRegenForPlayer(
  ctx: RuntimeManpowerEconomyContext,
  player: RuntimePlayer,
  nowMs: number
): void {
  ctx.applyEconomyAccrual(player, nowMs);
  refreshManpowerOnlyForPlayer(ctx, player, nowMs);
}

// A player's first manpower settle is the start of their empire: a new human
// just joined, or an AI empire at season start (persisted players already
// carry manpowerUpdatedAt, so nobody existing gets it). Every new empire lands
// with the one-time landing reserve, allowed above the cap like a Waystation
// grant; an empire landing after the season started also gets the regen its
// starting capital would have earned since then (landingManpowerReserve).
// landingReserveGranted is persisted and also set on records rebuilt from
// existing territory (runtime-gross-income-repair.ts), so it can never be
// granted twice. Barbarians are not empires (their cap is effectively
// unlimited -- see playerManpowerCap).
const grantLandingManpowerReserve = (ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer, cap: number, nowMs: number): void => {
  if (player.id.startsWith("barbarian-") || player.landingReserveGranted) return;
  grantOverflowManpower(player, landingManpowerReserve(nowMs, ctx.seasonStartedAt?.()), cap);
  player.landingReserveGranted = true;
};

/**
 * A respawn after elimination is a fresh landing: the same one-time reserve
 * (base + late-join catch-up) a brand-new empire gets, on top of the manpower
 * the respawn already topped up to the starting amount. Unlike the first
 * landing it is not gated on landingReserveGranted -- every respawn lands anew.
 */
export function grantRespawnLandingReserve(ctx: RuntimeManpowerEconomyContext, player: RuntimePlayer): void {
  if (player.id.startsWith("barbarian-")) return;
  grantOverflowManpower(player, landingManpowerReserve(ctx.now(), ctx.seasonStartedAt?.()), playerManpowerCap(ctx, player));
  player.landingReserveGranted = true;
}

/**
 * Manpower-only variant of {@link applyManpowerRegenForPlayer} that skips the
 * economy-accrual side effect. The accrual is O(territory tiles) per call
 * (it sorts the player's territory tile keys for upkeep collection); doing
 * it per player on every planner-state export was the dominant source of
 * the recurring 1.4-2.0 s `sync_players_export` block on staging. Skipping
 * here is safe because the accrual still runs on every real command path
 * and on the periodic tick, so player gold/resources catch up within a
 * single planner cycle.
 */
export function refreshManpowerOnlyForPlayer(
  ctx: RuntimeManpowerEconomyContext,
  player: RuntimePlayer,
  nowMs: number
): void {
  const cap = playerManpowerCap(ctx, player);
  if (!Number.isFinite(player.manpower)) {
    player.manpower = cap;
    delete player.manpowerBanked;
    grantLandingManpowerReserve(ctx, player, cap, nowMs);
    player.manpowerUpdatedAt = nowMs;
    player.manpowerCapSnapshot = cap;
    return;
  }
  const previousCap = Number.isFinite(player.manpowerCapSnapshot) ? player.manpowerCapSnapshot! : cap;
  if (cap > previousCap) {
    player.manpower = Math.min(manpowerCeiling(player, cap), Math.max(0, player.manpower) + (cap - previousCap));
  }
  if (!Number.isFinite(player.manpowerUpdatedAt)) {
    player.manpower = Math.max(0, Math.min(manpowerCeiling(player, cap), player.manpower));
    grantLandingManpowerReserve(ctx, player, cap, nowMs);
    settleWaystationManpowerOverflow(player, cap);
    player.manpowerUpdatedAt = nowMs;
    player.manpowerCapSnapshot = cap;
    return;
  }
  const { manpower, banked } = accrueManpower(player, cap, playerManpowerRegenPerMinute(ctx, player), nowMs);
  // accrueManpower only raises the pool when a refill lands (see its doc).
  noteAwayManpowerRefill(player, manpower - player.manpower, nowMs);
  player.manpower = manpower;
  if (banked > MANPOWER_EPSILON) player.manpowerBanked = banked;
  else delete player.manpowerBanked;
  settleWaystationManpowerOverflow(player, cap);
  player.manpowerUpdatedAt = nowMs;
  player.manpowerCapSnapshot = cap;
}

/** Settle resource-network owners at the old rate before a tile write changes their network bonuses. */
export function settleResourceNetworkOwnersBeforeTileChange(ctx: RuntimeManpowerEconomyContext, previous: DomainTileState | undefined, next: DomainTileState): void {
  if (previous && !economyRelevantTileFieldsChanged(previous, next)) return;
  const now = ctx.now();
  const owners = new Set([previous?.ownerId, next.ownerId]);
  for (const id of owners) {
    const owner = id ? ctx.players?.get(id) : undefined;
    // A pool never settled yet (a House landing now) is set by its first settle after this write: settling it here, with
    // no AFC counted and so a cap of 0, would empty it.
    if (owner && Number.isFinite(owner.manpowerUpdatedAt) && NETWORK_RESOURCES.some(resource => owner.techIds.has(RESOURCE_NETWORKS[resource].tech))) {
      ctx.settlePassiveIncome?.(owner, now);
      applyManpowerRegenForPlayer(ctx, owner, now);
    }
  }
}
