import type { ManpowerBreakdown } from "@border-empires/sim-protocol";
import {
  ANCILLARY_DEPOT_MANPOWER_CAP_BONUS,
  ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE,
  MANPOWER_REGEN_GLOBAL_FLOOR,
  CENSUS_DIRECTORATE_REGEN_PER_MANPOWER_BUILDING,
  NEURAL_WORKS_NETWORK_MANPOWER_CAP_PER_ANCILLARY_DEPOT,
  NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY,
  STARTING_CAPITAL_MANPOWER_CAP,
  STARTING_CAPITAL_MANPOWER_REGEN_PER_MINUTE,
  TOWN_MANPOWER_BY_TIER,
  manpowerRegenWeightForSettlementIndex
} from "@border-empires/game-domain";
import { MANPOWER_REFILL_WINDOW_MS, TOWN_FOCUS_MULTIPLIERS, biotaAdjustedTownManpower, lastManpowerRefillAtMs, terrainAdjustedTownManpower, type BiotaTownSupply } from "@border-empires/shared";

import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import { manpowerCeiling } from "./runtime-manpower-ceiling.js";
import type { RuntimePlayer } from "./runtime-types.js";

type TownTier = keyof typeof TOWN_MANPOWER_BY_TIER;
/** Biota supply per town (runtime-manpower-structure-bonus.ts); a short town gives part of the way from Town to its tier's manpower. */
type BiotaSupply = ReadonlyMap<string, BiotaTownSupply> | undefined;
const townManpower = (summary: PlayerRuntimeSummary, tileKey: string, tier: TownTier, biota: BiotaSupply): { cap: number; regenPerMinute: number } =>
  biotaAdjustedTownManpower(tier, summary.ownedTownProfileByTile?.get(tileKey), summary.ownedTownCoastalByTile?.get(tileKey), biota?.get(tileKey));
/** Town focus regen multiplier (docs/town-focus-plan.md): scales the town's own regen only, never its cap. */
const townFocusRegenMult = (summary: PlayerRuntimeSummary, tileKey: string): number =>
  TOWN_FOCUS_MULTIPLIERS[summary.ownedTownFocusByTile?.get(tileKey) ?? "BALANCED"].manpowerRegen;

// Starting capital is a separate,
// AFC-backed manpower source — distinct from TOWN_MANPOWER_BY_TIER.SETTLEMENT
// — and is added on top of every owned town's contribution rather than acting
// as a Math.max floor. A floor would mask a captured town's own contribution
// (e.g. a first SETTLEMENT town would add nothing if its regen sat under the
// floor); additive keeps "capture a town -> visibly more manpower" true from
// town #1 onward.
// §4.4: Ancillary Depot grants a flat, unconditional manpower-cap bonus to
// the town it's built in —
// ancillaryDepotCount is a simple count of the player's own Ancillary Depots,
// regardless of network. neuralWorksNetworkAncillaryDepotCount is the sum,
// across every one of the player's Neural-Works-anchored connected-town
// networks, of the Ancillary Depots in that network (see
// neuralWorksNetworkAncillaryDepotCountForPlayer in economy-network.ts) — kept
// as a separate parameter since it uses a different per-Ancillary-Depot rate.
export const playerManpowerCapFromSummary = (
  summary: PlayerRuntimeSummary,
  ancillaryDepotCount = 0,
  // Tech-tree redesign: this is now Reserve Lattice' network amplification of
  // Ancillary Factory (Ancillary Depot) — Neural Works no longer touches it.
  reserveLatticeNetworkAncillaryDepotCount = 0,
  ancillaryFactoryCapacityBonusByTown?: ReadonlyMap<string, number>,
  biota?: BiotaSupply
): number => {
  let cap = 0;
  for (const [tileKey, tier] of summary.ownedTownTierByTile) {
    cap += townManpower(summary, tileKey, tier, biota).cap;
  }
  cap += ancillaryDepotCount * ANCILLARY_DEPOT_MANPOWER_CAP_BONUS;
  cap += reserveLatticeNetworkAncillaryDepotCount * NEURAL_WORKS_NETWORK_MANPOWER_CAP_PER_ANCILLARY_DEPOT;
  if (ancillaryFactoryCapacityBonusByTown) cap += [...ancillaryFactoryCapacityBonusByTown.values()].reduce((sum, amount) => sum + amount, 0);
  // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
  // flat SETTLEMENT-tier baseline once per House, not terrain-scaled -- deliberately
  // NOT part of the ownedTownTierByTile loop above (an AFC is not a town).
  cap += Math.min(summary.ownedAfcTileKeys.size, 1) * TOWN_MANPOWER_BY_TIER.SETTLEMENT.cap;
  return (summary.ownedAfcTileKeys.size > 0 ? STARTING_CAPITAL_MANPOWER_CAP : 0) + cap;
};

export const playerManpowerRegenPerMinuteFromSummary = (
  summary: PlayerRuntimeSummary,
  // Tech-tree redesign: Neural Works's job narrows to Ancillary Factory
  // amplification only (see neuralWorksNetworkAncillaryFactoryCountForPlayer).
  neuralWorksNetworkAncillaryFactoryCount = 0,
  ancillaryFactoryCount = 0,
  censusDirectorateManpowerBuildingCount = 0,
  // Galactic meta-layer v0 Dyson Array stand-in (§5, §12 of
  // docs/galactic-campaign-design.md): the most recent season's Planet
  // winner's one-time starting bonus, granted via pendingGalacticWonderBonus.
  // See DomainPlayer.galacticWonderManpowerRegenBonusPerMinute.
  galacticWonderManpowerRegenBonusPerMinute = 0,
  biota?: BiotaSupply
): number => {
  let regen = 0;
  let index = 0;
  for (const [tileKey, tier] of summary.ownedTownTierByTile) {
    const base = townManpower(summary, tileKey, tier, biota).regenPerMinute * townFocusRegenMult(summary, tileKey);
    regen += base * manpowerRegenWeightForSettlementIndex(index);
    index += 1;
  }
  const ancillaryFactoryStandaloneBonus = ancillaryFactoryCount * ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE;
  const neuralWorksNetworkBonus = neuralWorksNetworkAncillaryFactoryCount * NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY;
  const censusDirectorateBonus = censusDirectorateManpowerBuildingCount * CENSUS_DIRECTORATE_REGEN_PER_MANPOWER_BUILDING;
  // AFC flat baseline (see playerManpowerCapFromSummary above): added
  // unconditionally, never weighted by manpowerRegenWeightForSettlementIndex.
  const afcBonus = Math.min(summary.ownedAfcTileKeys.size, 1) * TOWN_MANPOWER_BY_TIER.SETTLEMENT.regenPerMinute;
  return Math.max(
    MANPOWER_REGEN_GLOBAL_FLOOR,
    (summary.ownedAfcTileKeys.size > 0 ? STARTING_CAPITAL_MANPOWER_REGEN_PER_MINUTE : 0) +
      regen +
      ancillaryFactoryStandaloneBonus +
      neuralWorksNetworkBonus +
      censusDirectorateBonus +
      afcBonus +
      galacticWonderManpowerRegenBonusPerMinute
  );
};

const townTierLabel = (tier: TownTier, count: number): string => {
  const labels: Record<TownTier, { singular: string; plural: string }> = {
    SETTLEMENT: { singular: "Settlement", plural: "Settlements" },
    TOWN: { singular: "Town", plural: "Towns" },
    CITY: { singular: "City", plural: "Cities" },
    GREAT_CITY: { singular: "Great City", plural: "Great Cities" },
    METROPOLIS: { singular: "Monumental City", plural: "Monumental Cities" }
  };
  const label = labels[tier];
  if (count === 1) return label.singular;
  return `${count} ${label.plural}`;
};

const manpowerRegenWeightNote = (weight: number): string | undefined => {
  if (weight === 1) return undefined;
  return `${Math.round(weight * 100)}% scaling`;
};

export const playerManpowerBreakdownFromSummary = (
  summary: PlayerRuntimeSummary,
  ancillaryDepotCount = 0,
  reserveLatticeNetworkAncillaryDepotCount = 0,
  neuralWorksNetworkAncillaryFactoryCount = 0,
  ancillaryFactoryCount = 0,
  censusDirectorateManpowerBuildingCount = 0,
  galacticWonderManpowerRegenBonusPerMinute = 0,
  ancillaryFactoryCapacityBonusByTown?: ReadonlyMap<string, number>,
  biota?: BiotaSupply
): ManpowerBreakdown => {
  const capByTier = new Map<TownTier, { count: number; amount: number }>();
  const regenByTierAndWeight = new Map<string, { tier: TownTier; count: number; amount: number; weight: number }>();
  let index = 0;
  for (const [tileKey, tier] of summary.ownedTownTierByTile) {
    const capBase = terrainAdjustedTownManpower(tier, summary.ownedTownProfileByTile?.get(tileKey), summary.ownedTownCoastalByTile?.get(tileKey)).cap;
    if (capBase !== 0) {
      const current = capByTier.get(tier) ?? { count: 0, amount: 0 };
      capByTier.set(tier, { count: current.count + 1, amount: current.amount + capBase });
    }
    const regenBase = terrainAdjustedTownManpower(tier, summary.ownedTownProfileByTile?.get(tileKey), summary.ownedTownCoastalByTile?.get(tileKey)).regenPerMinute;
    if (regenBase !== 0) {
      const weight = manpowerRegenWeightForSettlementIndex(index);
      const key = `${tier}:${weight}`;
      const current = regenByTierAndWeight.get(key) ?? { tier, count: 0, amount: 0, weight };
      regenByTierAndWeight.set(key, { ...current, count: current.count + 1, amount: current.amount + regenBase * weight });
    }
    index += 1;
  }
  const shortfall = biotaShortfall(summary, biota);
  const focusRegenDelta = townFocusRegenDelta(summary, biota);
  const capLines = [...capByTier.entries()].map(([tier, line]) => ({
    label: townTierLabel(tier, line.count),
    amount: line.amount
  }));
  const regenLines = [...regenByTierAndWeight.values()].map((line) => {
    const note = manpowerRegenWeightNote(line.weight);
    return {
      label: townTierLabel(line.tier, line.count),
      amount: line.amount,
      ...(note ? { note } : {})
    };
  });
  const capLinesWithAncillaryDepot =
    ancillaryDepotCount > 0
      ? [...capLines, { label: "Ancillary Depot", amount: ancillaryDepotCount * ANCILLARY_DEPOT_MANPOWER_CAP_BONUS }]
      : capLines;
  if (ancillaryFactoryCapacityBonusByTown && ancillaryFactoryCapacityBonusByTown.size > 0) {
    capLinesWithAncillaryDepot.push({ label: "Ancillary Depot", amount: [...ancillaryFactoryCapacityBonusByTown.values()].reduce((sum, amount) => sum + amount, 0) });
  }
  if (ancillaryFactoryCount > 0) {
    regenLines.push({ label: "Ancillary Factory", amount: ancillaryFactoryCount * ANCILLARY_FACTORY_STANDALONE_REGEN_PER_MINUTE });
  }
  if (neuralWorksNetworkAncillaryFactoryCount > 0) {
    regenLines.push({
      label: "Neural Works Network",
      amount: neuralWorksNetworkAncillaryFactoryCount * NEURAL_WORKS_NETWORK_MANPOWER_REGEN_PER_ANCILLARY_FACTORY
    });
  }
  if (censusDirectorateManpowerBuildingCount > 0) {
    regenLines.push({
      label: "Census Directorate",
      amount: censusDirectorateManpowerBuildingCount * CENSUS_DIRECTORATE_REGEN_PER_MANPOWER_BUILDING
    });
  }
  if (galacticWonderManpowerRegenBonusPerMinute > 0) {
    regenLines.push({ label: "Galactic Wonder", amount: galacticWonderManpowerRegenBonusPerMinute });
  }
  const capLinesWithNeuralWorksNetwork =
    reserveLatticeNetworkAncillaryDepotCount > 0
      ? [
          ...capLinesWithAncillaryDepot,
          { label: "Reserve Lattice Network", amount: reserveLatticeNetworkAncillaryDepotCount * NEURAL_WORKS_NETWORK_MANPOWER_CAP_PER_ANCILLARY_DEPOT }
        ]
      : capLinesWithAncillaryDepot;
  if (summary.ownedAfcTileKeys.size > 0) {
    capLinesWithNeuralWorksNetwork.push({ label: "Automated Fabrication Complex", amount: TOWN_MANPOWER_BY_TIER.SETTLEMENT.cap });
    regenLines.push({ label: "Automated Fabrication Complex", amount: TOWN_MANPOWER_BY_TIER.SETTLEMENT.regenPerMinute });
  }
  // Starting Capital is always present (§4.3) — unlike the old floor-based
  // "Base minimum" fallback, it's listed unconditionally alongside any town
  // lines rather than only appearing when there are no towns.
  if (shortfall.count > 0) {
    const label = `Unruly ${shortfall.count === 1 ? "town" : "towns"}, short of biota (${shortfall.count})`;
    capLinesWithNeuralWorksNetwork.push({ label, amount: -shortfall.cap });
    regenLines.push({ label, amount: -shortfall.regen });
  }
  if (focusRegenDelta !== 0) regenLines.push({ label: "Town focus", amount: focusRegenDelta });
  return {
    cap: [...(summary.ownedAfcTileKeys.size > 0 ? [{ label: "AFC baseline", amount: STARTING_CAPITAL_MANPOWER_CAP }] : []), ...capLinesWithNeuralWorksNetwork],
    regen: [...(summary.ownedAfcTileKeys.size > 0 ? [{ label: "AFC baseline", amount: STARTING_CAPITAL_MANPOWER_REGEN_PER_MINUTE }] : []), ...regenLines]
  };
};

/** Manpower lost to towns short of biota (regen weighted like the town lines). */
const biotaShortfall = (summary: PlayerRuntimeSummary, biota: BiotaSupply): { count: number; cap: number; regen: number } => {
  const result = { count: 0, cap: 0, regen: 0 };
  if (!biota) return result;
  let index = 0;
  for (const [tileKey, tier] of summary.ownedTownTierByTile) {
    const supply = biota.get(tileKey);
    if (supply && supply.received < supply.needed) {
      const profile = summary.ownedTownProfileByTile?.get(tileKey), coastal = summary.ownedTownCoastalByTile?.get(tileKey);
      const full = terrainAdjustedTownManpower(tier, profile, coastal), reduced = townManpower(summary, tileKey, tier, biota);
      result.count += 1;
      result.cap += full.cap - reduced.cap;
      result.regen += (full.regenPerMinute - reduced.regenPerMinute) * manpowerRegenWeightForSettlementIndex(index);
    }
    index += 1;
  }
  return result;
};

/** Regen gained or lost to town focus, weighted like the town lines, so the breakdown sums to the real regen. */
const townFocusRegenDelta = (summary: PlayerRuntimeSummary, biota: BiotaSupply): number => {
  let delta = 0;
  let index = 0;
  for (const [tileKey, tier] of summary.ownedTownTierByTile) {
    const mult = townFocusRegenMult(summary, tileKey);
    if (mult !== 1) delta += townManpower(summary, tileKey, tier, biota).regenPerMinute * (mult - 1) * manpowerRegenWeightForSettlementIndex(index);
    index += 1;
  }
  return delta;
};

/** Spendable manpower plus regen accrued in the current refill window but not yet paid out. */
export type ManpowerAccrual = { manpower: number; banked: number };

/**
 * Settles manpower at `nowMs`. Regeneration accrues continuously into a bank
 * (`manpowerBanked`) at the rate in force since the last settle, exactly like
 * the old continuous model, but it only becomes spendable at the player's
 * refill boundaries (see MANPOWER_REFILL_WINDOW_MS in shared): crossing a
 * boundary releases everything banked through it. Because the bank is settled
 * at the current rate on every settle (every command and the 15s player-update
 * tick), a rate change (a captured town, a new structure, the Iron Levy's regen
 * freeze) only applies from when it happened, never retroactively to the whole
 * window. Nothing accrues while at or above the cap, and the bank never grows
 * past the room left under the cap.
 */
export const accrueManpower = (
  player: RuntimePlayer,
  cap: number,
  regenPerMinute: number,
  nowMs: number
): ManpowerAccrual => {
  const banked = Math.max(0, player.manpowerBanked ?? 0);
  if (!Number.isFinite(player.manpower)) return { manpower: cap, banked: 0 };
  const ceiling = manpowerCeiling(player, cap);
  if (!Number.isFinite(player.manpowerUpdatedAt)) return { manpower: Math.min(ceiling, Math.max(0, player.manpower)), banked };
  // Waystation overflow above the cap: held as-is (up to the ceiling), no regen until spent back under the cap.
  if (player.manpower >= cap) return { manpower: Math.min(ceiling, player.manpower), banked: 0 };
  const rate = Math.max(0, regenPerMinute);
  const updatedAt = player.manpowerUpdatedAt!;
  const boundary = lastManpowerRefillAtMs(player.id, nowMs);
  let manpower = Math.max(0, player.manpower);
  let pending = banked;
  let accrueFrom = updatedAt;
  if (boundary > updatedAt) {
    manpower = Math.min(cap, manpower + pending + (rate * (boundary - updatedAt)) / 60_000);
    pending = 0;
    accrueFrom = boundary;
  }
  pending += (rate * Math.max(0, nowMs - accrueFrom)) / 60_000;
  return { manpower, banked: Math.min(pending, Math.max(0, cap - manpower)) };
};

/** Manpower available to spend at `nowMs` (see {@link accrueManpower}). */
export const effectiveManpowerAt = (
  player: RuntimePlayer,
  cap: number,
  regenPerMinute: number,
  nowMs: number
): number => accrueManpower(player, cap, regenPerMinute, nowMs).manpower;

/** Next payout at the current rate, retaining the bank earned at historical rates. */
export const nextManpowerBatchAmount = (player: RuntimePlayer, cap: number, rate: number): number => {
  const settledAt = player.manpowerUpdatedAt ?? Date.now();
  const boundary = lastManpowerRefillAtMs(player.id, settledAt) + MANPOWER_REFILL_WINDOW_MS;
  return Math.max(0, effectiveManpowerAt(player, cap, rate, boundary) - player.manpower);
};
