import { biotaDemandTowns, networkSupplyStatus } from "../resource-networks/resource-network-status.js";
import { developedNetworkSites } from "../resource-networks/resource-networks.js";
import { installedAfcModuleTechIds } from "../afc-module-build-access/afc-module-build-access.js";
import type { DomainPlayer, DomainStrategicResourceKey, DomainTileState } from "@border-empires/game-domain";

import {
  DOCK_INCOME_PER_MIN,
  manufactoryGoldProductionMultiplier,
  PASSIVE_INCOME_MULT,
  plainTownCoinPerMinute,
  SETTLEMENT_BASE_GOLD_PER_MIN,
  townCoinBonusMultiplier,
  townEarnsCoin,
  townFlatCoinPerMinute,
  townFoodUpkeepPerMinute,
  townPopulationMultiplier,
  UPKEEP_MINUTES_PER_DAY
} from "@border-empires/game-domain";
import { townCoinSites } from "../building-site/town-building-sites.js";
import { townCostRows } from "../town-costs/town-costs.js";
import { EMPIRE_INTEGRITY_INCOME_LABEL, townFocusMultipliers, biotaBlend, biotaShareMet, converterModeOf, isInnerSupportRing, resolvedTownCoastal, resolvedTownTerrainProfileId, supportRingCandidates, supportRingRadiusForTier, townSupportCoinRatios, townTerrainModifiers, type TownSupportCounts } from "@border-empires/shared";
import { converterOutputPerMinute, structureUpkeepPerMinute } from "./player-update-economy-converters.js";
import {
  buildConnectedTownNetworkForPlayer,
  buildFedTownKeys,
  dockBaseGoldPerMinuteForPlayer,
  enrichTownWithConnectedNetwork,
  firstThreeTownKeysForPlayer,
  firstThreeTownMultipliersForTile,
  hasSupportedStructure,
  supportTileBelongsToTown,
  type ConnectedTownNetworkEntry,
  type DockEconomyContext,
  type EconomyPlayer
} from "../economy-network/economy-network.js";
import { supportedConverterGoldPerMinuteForTown } from "../economy-network/economy-network-converter-support.js";
import type { PlayerRuntimeSummary } from "../player-runtime-summary.js";
import { summedBonusMultiplierForPlayer } from "../tech-domain-bridge/summed-bonus.js";
import { multiplicativeEffectForPlayer } from "../tech-domain-bridge/tech-domain-bridge.js";
import { radiusStructureKeysForSettledTiles } from "../tile-yield-view/tile-yield-view.js";

type StrategicResourceKey = DomainStrategicResourceKey;
type EconomyResourceKey = StrategicResourceKey | "GOLD";
type EconomyBucket = {
  label: string;
  amountPerMinute: number;
  count: number;
  resourceKey?: EconomyResourceKey;
  note?: string;
};

type EconomyBreakdown = Record<EconomyResourceKey, { sources: EconomyBucket[]; sinks: EconomyBucket[] }>;
type UpkeepPerMinute = { food: number; titanium: number; umbrite: number; crystal: number; gold: number };
type UpkeepLastTick = {
  foodCoverage: number;
  gold: { contributors: EconomyBucket[] };
  food: { contributors: EconomyBucket[] };
  titanium: { contributors: EconomyBucket[] };
  crystal: { contributors: EconomyBucket[] };
  umbrite: { contributors: EconomyBucket[] };
};

/** Economy line for the town-coin domains (townGoldOutputMult), apart from the per-town "Towns" sum. */
export const DOMAIN_TOWN_BONUS_LABEL = "Domain town bonus";

export type PlayerUpdateEconomySnapshot = {
  resourceTradeProjection?: import("../resource-supply-trades/resource-supply-projection-cache.js").ResourceSupplyProjectionCache;
  networkSupply?: import("@border-empires/shared").NetworkSupplyStatus | undefined;
  incomePerMinute: number;
  /** The Empire Integrity multiplier this snapshot was built with (1 = none). */
  integrityEconMult: number;
  strategicProductionPerMinute: Record<StrategicResourceKey, number>;
  upkeepPerMinute: UpkeepPerMinute;
  upkeepLastTick: UpkeepLastTick;
  economyBreakdown: EconomyBreakdown;
  /** Coin/min each town short of sedative biota is not earning, on its own Coin figure's basis (before domain share and Integrity); omitted when none. */
  biotaMissingGoldPerMinuteByTown?: Record<string, number>;
};

// Rounding precision here (and on every other .toFixed(...) in this file)
// was bumped from 4 to 6 decimal places for the gold rescope: gold
// amounts are now ~288x
// smaller, and 4dp rounding on intermediate bucket sums was coarse enough
// relative to the new magnitudes that two independently-accumulated chains
// could round to different 4th-decimal values despite being mathematically
// identical. 6dp restores that invariant at the new scale.
const addBucket = (
  buckets: Map<string, EconomyBucket>,
  label: string,
  amountPerMinute: number,
  options: { count?: number; resourceKey?: EconomyResourceKey; note?: string } = {}
): void => {
  if (!(amountPerMinute > 0)) return;
  const current = buckets.get(label);
  if (current) {
    current.amountPerMinute = Number((current.amountPerMinute + amountPerMinute).toFixed(6));
    current.count += options.count ?? 1;
    return;
  }
  buckets.set(label, {
    label,
    amountPerMinute: Number(amountPerMinute.toFixed(6)),
    count: options.count ?? 1,
    ...(options.resourceKey ? { resourceKey: options.resourceKey } : {}),
    ...(options.note ? { note: options.note } : {})
  });
};

const sortedBuckets = (buckets: Map<string, EconomyBucket>): EconomyBucket[] =>
  [...buckets.values()].sort((left, right) => (right.amountPerMinute - left.amountPerMinute) || left.label.localeCompare(right.label));

// FOOD joined TITANIUM/CRYSTAL/UMBRITE as slot-based, not produced —
// there's only one food mechanic now (slot
// dormancy). FARM/FISH still grant FOOD *slot supply* (structure-slots.ts),
// a separate, untouched mechanism.
const strategicProductionPerMinuteForResource = (_resource: DomainTileState["resource"] | undefined): number => 0;

const strategicResourceForTile = (resource: DomainTileState["resource"] | undefined): StrategicResourceKey | undefined => {
  switch (resource) {
    case "FARM":
    case "FISH":
      return "FOOD";
    default:
      return undefined;
  }
};

export { townFoodUpkeepPerMinute, townPopulationMultiplier };
export { converterOutputPerMinute, structureUpkeepPerMinute } from "./player-update-economy-converters.js";
export { buildFedTownKeys, hasSupportedStructure } from "../economy-network/economy-network.js";

export const supportSummaryForTown = (
  playerId: string,
  tile: DomainTileState,
  tiles: ReadonlyMap<string, DomainTileState>
): TownSupportCounts => {
  const counts: TownSupportCounts = { supportCurrent: 0, supportMax: 0, innerCurrent: 0, innerMax: 0 };
  if (tile.ownershipState !== "SETTLED") return counts;
  const radius = supportRingRadiusForTier(tile.town?.populationTier);
  for (const { tile: neighbor, dx, dy } of supportRingCandidates(tiles, tile.x, tile.y, radius)) {
    if (neighbor.terrain !== "LAND") continue;
    if (!supportTileBelongsToTown(playerId, neighbor, tile, tiles)) continue;
    const held = neighbor.ownerId === playerId && neighbor.ownershipState === "SETTLED";
    counts.supportMax += 1;
    if (held) counts.supportCurrent += 1;
    if (isInnerSupportRing(dx, dy)) {
      counts.innerMax += 1;
      if (held) counts.innerCurrent += 1;
    }
  }
  return counts;
};

export const buildStrategicProductionForSettledTiles = (
  summary: PlayerRuntimeSummary,
  settledTiles: readonly DomainTileState[],
  hydroworksKeys: ReadonlySet<string> = radiusStructureKeysForSettledTiles(settledTiles).hydroworksKeys
): Record<StrategicResourceKey, number> => {
  const strategicProductionPerMinute = {
    ...summary.strategicProductionPerMinute
  };

  for (const tile of settledTiles) {
    const structure = tile.economicStructure;
    if (!structure || structure.ownerId !== tile.ownerId || structure.status !== "active") continue;
    const output = converterOutputPerMinute(structure.type);
    for (const [resourceKey, amount] of Object.entries(output) as Array<[StrategicResourceKey, number]>) {
      strategicProductionPerMinute[resourceKey] += amount;
    }
  }

  return strategicProductionPerMinute;
};

/** A town's Coin a minute, and the `plain` Coin its percentage bonuses are measured on (0 for a settlement, which takes none). */
const townCoinForPlayer = (
  player: EconomyPlayer,
  tile: DomainTileState,
  town: NonNullable<DomainTileState["town"]>,
  tiles: ReadonlyMap<string, DomainTileState>,
  fedTownKeys: ReadonlySet<string>,
  firstThreeTownKeys: ReadonlySet<string> = new Set<string>(),
  connectedClearingHouseKeys?: readonly string[],
  // §5.4: dormant economicStructure tile keys ("x,y") for this player — a
  // dormant Manufactory/Trade Nexus/Clearing House stops granting its gold
  // bonus, same as hasSupportedStructure's matching param.
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set(),
  // Manufactory-style attribution: gold/minute from active EXCHANGE-mode
  // converters (Aether Condenser/Titanium Works/Umbrite Works) in this
  // town's support ring — see supportedConverterGoldPerMinuteForTown.
  // Excluded for SETTLEMENT-tier towns via the early return below, same gate
  // MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN already uses.
  converterGoldPerMinute: number = 0,
  // Share of the town's sedative biota need that is met (biota-town-output.ts): a
  // short City+ earns between a Town's coin and its own tier's.
  biotaShare: number = 1
): { coin: number; plain: number } => {
  const incomeMultiplier = player.mods?.income ?? 1;
  const tileKey = `${tile.x},${tile.y}`;
  const isSettlement = town.populationTier === "SETTLEMENT" || !town.populationTier;
  const terrainGoldMultiplier = townTerrainModifiers(
    resolvedTownTerrainProfileId(town.terrainProfile, tile.landBiome),
    resolvedTownCoastal(town.terrainProfile, tile.landBiome, town.coastal)
  ).goldMultiplier;
  // Town focus (docs/town-focus-plan.md): Commerce raises, Growth and Levy lower the town's whole Coin.
  const focusCoinMult = townFocusMultipliers(town).coin;
  if (isSettlement) return { coin: SETTLEMENT_BASE_GOLD_PER_MIN * terrainGoldMultiplier * incomeMultiplier * PASSIVE_INCOME_MULT * focusCoinMult, plain: 0 };
  if (!fedTownKeys.has(tileKey)) return { coin: 0, plain: 0 };
  const support = supportSummaryForTown(player.id, tile, tiles);
  // manufactory-stacking task: MANUFACTORY's gold bonus stacks additively per active
  // Manufactory in the support ring (manufactoryGoldProductionMultiplier), not a
  // boolean "any Manufactory" gate — see countSupportedStructures.
  // Each counts for more on the right ground and beside its own kind (building-site/).
  const sites = townCoinSites(player.id, tile, tiles, dormantEconomicStructureKeys);
  // connectedClearingHouseKeys is pre-filtered to ONLY towns with a CH at
  // network-build time. Re-verify defensively — a progression command may
  // have destroyed a CH between build and read — but the candidate set is
  // O(#CH_towns), not O(#connected_towns), so this is O(1) in practice.
  const clearingHouseActive =
    hasSupportedStructure(player.id, tile, "CLEARING_HOUSE", tiles, false, dormantEconomicStructureKeys) ||
    (connectedClearingHouseKeys ?? []).some((key) => {
      const connectedTile = tiles.get(key);
      return connectedTile
        ? hasSupportedStructure(player.id, connectedTile, "CLEARING_HOUSE", tiles, false, dormantEconomicStructureKeys)
        : false;
    });
  const { goldMult: firstThreeTownMult } = firstThreeTownMultipliersForTile(player, firstThreeTownKeys, tileKey);
  if (!townEarnsCoin({ manufactories: sites.manufactories, hasTradeNexus: sites.hasTradeNexus, converterCoin: converterGoldPerMinute })) return { coin: 0, plain: 0 };
  const ratios = townSupportCoinRatios(support);
  const plain = focusCoinMult * plainTownCoinPerMinute(terrainGoldMultiplier, ratios.inner) * incomeMultiplier * PASSIVE_INCOME_MULT;
  // Bonuses add up on the plain coin (town-coin.ts); they never multiply each other.
  const coin = plain * townCoinBonusMultiplier({
    tierMultiplier: biotaBlend(townPopulationMultiplier("TOWN"), townPopulationMultiplier(town.populationTier), biotaShare),
    outerRatio: ratios.outer,
    connectedTownBonus: town.connectedTownBonus ?? 0,
    manufactoryMultiplier: manufactoryGoldProductionMultiplier(sites.manufactoryStrength, clearingHouseActive, multiplicativeEffectForPlayer(player, "clearingHouseUpliftMult")),
    firstThreeTownMultiplier: firstThreeTownMult
  }) + focusCoinMult * townFlatCoinPerMinute(sites.manufactoryStrength, converterGoldPerMinute + sites.tradeNexusCoinPerDay / UPKEEP_MINUTES_PER_DAY);
  return { coin, plain };
};

export const townGoldPerMinuteForPlayer = (...args: Parameters<typeof townCoinForPlayer>): number => townCoinForPlayer(...args).coin;

export { refreshTownEconomyFields } from "./player-update-economy-refresh.js";

export const buildPlayerUpdateEconomySnapshot = (
  player: DomainPlayer,
  summary: PlayerRuntimeSummary,
  tiles: ReadonlyMap<string, DomainTileState>,
  dockContext?: Pick<DockEconomyContext, "dockLinksByDockTileKey" | "players">,
  integrityEconMult: number = 1,
  // Reuse a caller-shared network so buildConnectedTownNetworkForPlayer
  // (O(settled_tiles + towns^2)) doesn't rebuild twice per cache-miss cycle.
  prebuiltTownNetwork?: ReadonlyMap<string, ConnectedTownNetworkEntry>,
  // §5.4: which of this player's towns have a dormant FOOD slot right now
  // (Runtime.foodDormantTownKeysForPlayer) — defaults to "nobody's dormant"
  // for callers that don't have Runtime access (dev-assert cross-checks).
  foodDormantTownKeys: ReadonlySet<string> = new Set(),
  // §5.4: dormant economicStructure tile keys for this player
  // (Runtime.dormantEconomicStructureKeysForPlayer) — same default-empty
  // convention as foodDormantTownKeys above.
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set(),
  // Capture resets modeLockedUntil as its shock timer (capture-structures.ts,
  // no separate captureShockUntil field) — EXCHANGE payout is suppressed
  // while mode is locked, from a build, flip, or capture reset alike.
  now: number = Date.now(),
  suppliedSites?: import("@border-empires/shared").NetworkSiteCounts,
  biotaTownSupply?: ReadonlyMap<string, import("@border-empires/shared").BiotaTownSupply>
): PlayerUpdateEconomySnapshot => {
  const incomeMultiplier = player.mods?.income ?? 1;
  let countedAfcBaseline = false;
  // Iterate the Set directly rather than spreading it — avoids a 250k-element
  // intermediate array allocation at scale. Same result, O(territory) either way
  // but no GC pressure from the spread.
  const settledTiles: DomainTileState[] = [];
  for (const tileKey of summary.territoryTileKeys) {
    const tile = tiles.get(tileKey);
    if (tile && tile.ownerId === player.id && tile.ownershipState === "SETTLED") settledTiles.push(tile);
  }
  const orderedTownTiles = [...summary.ownedTownTierByTile.keys()]
    .map((tileKey) => tiles.get(tileKey))
    .filter((tile): tile is DomainTileState => Boolean(tile?.town && tile.ownerId === player.id && tile.ownershipState === "SETTLED"));
  // radiusStructureKeysForSettledTiles is a radius scan over every settled
  // tile; compute it once and thread it through both the empire-wide
  // production total and the per-tile Hydrogarden breakdown below.
  const { hydroworksKeys } = radiusStructureKeysForSettledTiles(settledTiles);
  const strategicProductionPerMinute = buildStrategicProductionForSettledTiles(summary, settledTiles, hydroworksKeys);

  const fedTownKeys = buildFedTownKeys(player.id, summary, tiles, foodDormantTownKeys);
  const sites = suppliedSites ?? developedNetworkSites(settledTiles, player.id, dormantEconomicStructureKeys, player.techIds, installedAfcModuleTechIds(player.id, tiles, summary.ownedAfcTileKeys));
  const goldSources = new Map<string, EconomyBucket>();
  const goldSinks = new Map<string, EconomyBucket>();
  const foodSources = new Map<string, EconomyBucket>();
  const foodSinks = new Map<string, EconomyBucket>();
  const titaniumSources = new Map<string, EconomyBucket>();
  const titaniumSinks = new Map<string, EconomyBucket>();
  const crystalSources = new Map<string, EconomyBucket>();
  const crystalSinks = new Map<string, EconomyBucket>();
  const umbriteSources = new Map<string, EconomyBucket>();
  const umbriteSinks = new Map<string, EconomyBucket>();
  const addUpkeepSinks = (label: string, upkeep: Partial<Record<EconomyResourceKey, number>>): void => {
    if (upkeep.GOLD) addBucket(goldSinks, label, upkeep.GOLD, { count: 1 });
    if (upkeep.FOOD) addBucket(foodSinks, label, upkeep.FOOD, { count: 1 });
    if (upkeep.CRYSTAL) addBucket(crystalSinks, label, upkeep.CRYSTAL, { count: 1 });
    if (upkeep.TITANIUM) addBucket(titaniumSinks, label, upkeep.TITANIUM, { count: 1 });
    if (upkeep.UMBRITE) addBucket(umbriteSinks, label, upkeep.UMBRITE, { count: 1 });
  };
  const dockEconomyContext = dockContext
    ? { tiles, dockLinksByDockTileKey: dockContext.dockLinksByDockTileKey, ...(dockContext.players ? { players: dockContext.players } : {}), dormantEconomicStructureKeys }
    : undefined;
  const townNetwork =
    prebuiltTownNetwork ??
    buildConnectedTownNetworkForPlayer(player, tiles, settledTiles, { maxConnectedTownNames: 0, dormantEconomicStructureKeys });
  const firstThreeTownKeys = firstThreeTownKeysForPlayer(player.id, summary.ownedTownTierByTile.entries(), player);
  // Manufactory-style attribution (§built-like-Manufactory): an EXCHANGE-mode
  // converter in a town's support ring pays its gold through that town's own
  // production instead of as separate empire income — computed once per town
  // here so the main settled-tile loop below can (a) add each town's share
  // into its own goldPerMinute and (b) skip re-adding the same structure's
  // gold as a standalone bucket (townClaimedConverterKeys).
  const converterTownBonusByTileKey = new Map<string, number>();
  const townClaimedConverterKeys = new Set<string>();
  for (const townTile of orderedTownTiles) {
    const bonus = supportedConverterGoldPerMinuteForTown(player.id, townTile, tiles, dormantEconomicStructureKeys, now);
    if (bonus.total > 0) {
      converterTownBonusByTileKey.set(`${townTile.x},${townTile.y}`, bonus.total);
      for (const key of bonus.claimedTileKeys) townClaimedConverterKeys.add(key);
    }
  }
  // Replenishment update (docs/replenishment-update-plan.md D4): gold has no
  // storage cap any more, so the domains that used to carry townGoldCapMult/
  // dockGoldCapMult (Provincial Governors, Treasury State, Enduring Realm,
  // Golden Hegemony — see domain-tree.json) had nothing left to act on.
  // They now carry townGoldOutputMult instead — a real, ongoing income boost
  // rather than a bigger stockpile ceiling. dockGoldOutputMult already
  // boosted real dock income (dockBaseGoldPerMinuteForPlayer, below), so
  // docks needed no code change, just the domain-tree.json key swap.
  const townGoldOutputMult = summedBonusMultiplierForPlayer(player, "townGoldOutputMult");
  const biotaMissingGoldPerMinuteByTown: Record<string, number> = {};

  for (const tile of settledTiles) {
    const resourceKey = strategicResourceForTile(tile.resource);
    const resourceRate = strategicProductionPerMinuteForResource(tile.resource);
    if (resourceKey && resourceRate > 0) {
      const target =
        resourceKey === "FOOD" ? foodSources :
        resourceKey === "TITANIUM" ? titaniumSources :
        resourceKey === "CRYSTAL" ? crystalSources :
        umbriteSources;
      addBucket(
        target,
        tile.resource === "FARM" ? "Grain" :
          tile.resource === "FISH" ? "Fish" :
          tile.resource === "TITANIUM" ? "Titanium" :
          tile.resource === "GEMS" ? "Crystal" :
          "Umbrite",
        resourceRate,
        { count: 1, resourceKey }
      );
    }
    if (tile.town) {
      const tileKey = `${tile.x},${tile.y}`;
      const town = enrichTownWithConnectedNetwork(tile, townNetwork) ?? tile.town;
      const connectedClearingHouseKeys = townNetwork.get(tileKey)?.connectedClearingHouseKeys;
      const isSettlement = town.populationTier === "SETTLEMENT" || !town.populationTier;
      const biotaShare = biotaShareMet(biotaTownSupply?.get(tileKey));
      const coinAt = (share: number): { coin: number; plain: number } => townCoinForPlayer(
        player,
        tile,
        town,
        tiles,
        fedTownKeys,
        firstThreeTownKeys,
        connectedClearingHouseKeys,
        dormantEconomicStructureKeys,
        converterTownBonusByTileKey.get(tileKey) ?? 0,
        share
      );
      const { coin: rawGoldPerMinute, plain: plainGoldPerMinute } = coinAt(biotaShare);
      // The town screen's "missing … Coin/day" (client-hud-v2-town-biota.ts): the same per-town rate at a full biota
      // share, on the basis of the town's own Coin figure (no domain share or Integrity, as "Towns" below).
      const biotaMissing = biotaShare < 1 && !isSettlement ? coinAt(1).coin - rawGoldPerMinute : 0;
      if (biotaMissing > 0) biotaMissingGoldPerMinuteByTown[tileKey] = Number(biotaMissing.toFixed(6));
      // townGoldOutputMult excludes SETTLEMENT-tier towns, same exclusion
      // townGoldCapMult used before it — a fresh settlement's flat base rate
      // isn't meant to be boosted by administrative/treasury domains. The
      // domain share is its own line: "Towns" is the sum of the per-town
      // rates the Towns list and town screen show, which never carry it. It is a
      // share of the plain coin, like every other percentage (town-coin.ts).
      if (rawGoldPerMinute > 0) addBucket(goldSources, "Towns", rawGoldPerMinute, { count: 1 });
      if (!isSettlement) addBucket(goldSources, DOMAIN_TOWN_BONUS_LABEL, plainGoldPerMinute * (townGoldOutputMult - 1), { count: 1 });
      addBucket(foodSinks, "Town", townFoodUpkeepPerMinute(town.populationTier), { count: 1 });
    }
    // Automated Fabrication Complex (Phase 6, docs/manifest-tree-mapping-plan.md):
    // flat SETTLEMENT-tier baseline gold, not terrain-scaled and never
    // amplified by townGoldCapMult (mirrors the isSettlement branch above).
    // (The gold cap system this used to also feed was removed separately --
    // "No more gold cap" -- so this is just the income bucket now.)
    if (tile.afc?.ownerId === player.id && tile.afc.status === "active" && !countedAfcBaseline) {
      const afcGoldPerMinute = SETTLEMENT_BASE_GOLD_PER_MIN * incomeMultiplier * PASSIVE_INCOME_MULT;
      addBucket(goldSources, "Automated Fabrication Complex", afcGoldPerMinute, { count: 1 });
      countedAfcBaseline = true;
    }
    if (tile.dockId) {
      const dockGoldPerMinute = dockBaseGoldPerMinuteForPlayer(tile, player, dockEconomyContext) * incomeMultiplier * PASSIVE_INCOME_MULT;
      addBucket(goldSources, "Docks", dockGoldPerMinute > 0 ? dockGoldPerMinute : DOCK_INCOME_PER_MIN * PASSIVE_INCOME_MULT, { count: 1 });
    }
    // Observatory's CRYSTAL slot is still its only upkeep; Fort/Siege Battery now also drain FOOD + their resource (below).
    const structure = tile.economicStructure;
    if (structure?.ownerId === player.id && structure.status === "active") {
      const mode = converterModeOf(structure);
      addUpkeepSinks(structure.type, structureUpkeepPerMinute(structure.type, mode));
      const output = converterOutputPerMinute(structure.type, mode);
      if (output.TITANIUM) addBucket(titaniumSources, structure.type, output.TITANIUM, { count: 1 });
      if (output.CRYSTAL) addBucket(crystalSources, structure.type, output.CRYSTAL, { count: 1 });
      if (output.UMBRITE) addBucket(umbriteSources, structure.type, output.UMBRITE, { count: 1 });
      // §5.4: a dormant converter (slot supply can't cover its demand) is
      // still "active" in construction terms but pays out nothing — reuse the
      // same dormantEconomicStructureKeys the rest of the economy honors.
      // Also suppressed while mode-locked (build/flip/capture-reset), and
      // routed through incomeMultiplier/PASSIVE_INCOME_MULT like every other
      // passive gold source (§Phase 4 headroom caveat).
      const modeLocked = typeof structure.modeLockedUntil === "number" && structure.modeLockedUntil > now;
      // A converter claimed by a town's support ring (townClaimedConverterKeys)
      // already had its gold folded into that town's own "Towns" bucket above
      // (Manufactory-style attribution) — adding it again here would double-pay it.
      if (output.GOLD && !modeLocked && !dormantEconomicStructureKeys.has(`${tile.x},${tile.y}`) && !townClaimedConverterKeys.has(`${tile.x},${tile.y}`)) {
        addBucket(goldSources, structure.type, output.GOLD * incomeMultiplier * PASSIVE_INCOME_MULT, { count: 1 });
      }
    }
    for (const military of [tile.fort, tile.siegeBattery]) {
      if (military?.ownerId === player.id && military.status === "active" && military.variant) {
        addUpkeepSinks(military.variant, structureUpkeepPerMinute(military.variant));
      }
    }
  }

  const grossGold = [...goldSources.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0) * integrityEconMult;
  // The accrual path charges the same rows (runtime-upkeep-accrual.ts).
  for (const row of townCostRows(summary.ownedTownTierByTile.values(), grossGold)) addBucket(goldSinks, row.label, row.coinPerMinute, { count: row.count });

  const upkeepPerMinute = {
    food: Number([...foodSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6)),
    titanium: Number([...titaniumSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6)),
    umbrite: Number([...umbriteSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6)),
    crystal: Number([...crystalSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6)),
    gold: Number([...goldSinks.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6))
  };
  const rawIncomePerMinute = Number([...goldSources.values()].reduce((sum, bucket) => sum + bucket.amountPerMinute, 0).toFixed(6));
  const foodCoverage =
    upkeepPerMinute.food <= 0
      ? 1
      : Math.max(0, Math.min(1, (((player.strategicResources?.FOOD ?? 0) + strategicProductionPerMinute.FOOD) / upkeepPerMinute.food)));

  // Apply integrity multiplier after the food-gate so intermediate food logic is undisturbed.
  const incomePerMinute = Number((rawIncomePerMinute * integrityEconMult).toFixed(6));
  // Itemise the Integrity effect as its own (possibly negative) row, last, so
  // the GOLD sources always sum to the incomePerMinute accrual credits.
  const goldSourceRows = sortedBuckets(goldSources);
  const integrityGoldPerMinute = Number((incomePerMinute - rawIncomePerMinute).toFixed(6));
  if (integrityGoldPerMinute !== 0) goldSourceRows.push({ label: EMPIRE_INTEGRITY_INCOME_LABEL, amountPerMinute: integrityGoldPerMinute, count: 1 });

  return {
    incomePerMinute,
    integrityEconMult,
    ...(Object.keys(biotaMissingGoldPerMinuteByTown).length > 0 ? { biotaMissingGoldPerMinuteByTown } : {}),
    networkSupply: networkSupplyStatus(sites, biotaDemandTowns(player.id, orderedTownTiles, tiles, dormantEconomicStructureKeys)),
    strategicProductionPerMinute: {
      FOOD: Number((strategicProductionPerMinute.FOOD * integrityEconMult).toFixed(6)),
      TITANIUM: Number((strategicProductionPerMinute.TITANIUM * integrityEconMult).toFixed(6)),
      CRYSTAL: Number((strategicProductionPerMinute.CRYSTAL * integrityEconMult).toFixed(6)),
      UMBRITE: Number((strategicProductionPerMinute.UMBRITE * integrityEconMult).toFixed(6))
    },
    upkeepPerMinute,
    upkeepLastTick: {
      foodCoverage: Number(foodCoverage.toFixed(6)),
      gold: { contributors: sortedBuckets(goldSinks) },
      food: { contributors: sortedBuckets(foodSinks) },
      titanium: { contributors: sortedBuckets(titaniumSinks) },
      crystal: { contributors: sortedBuckets(crystalSinks) },
      umbrite: { contributors: sortedBuckets(umbriteSinks) }
    },
    economyBreakdown: {
      GOLD: { sources: goldSourceRows, sinks: sortedBuckets(goldSinks) },
      FOOD: { sources: sortedBuckets(foodSources), sinks: sortedBuckets(foodSinks) },
      TITANIUM: { sources: sortedBuckets(titaniumSources), sinks: sortedBuckets(titaniumSinks) },
      CRYSTAL: { sources: sortedBuckets(crystalSources), sinks: sortedBuckets(crystalSinks) },
      UMBRITE: { sources: sortedBuckets(umbriteSources), sinks: sortedBuckets(umbriteSinks) }
    }
  };
};
