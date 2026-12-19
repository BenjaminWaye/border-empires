import { multiplicativeEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";
import {
  CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES,
  LONG_PEACE_GROWTH_MULT,
  LONG_PEACE_MS,
  MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN,
  manufactoryGoldProductionMultiplier,
  converterExchangeGoldPerMinute,
  PASSIVE_INCOME_MULT,
  POPULATION_GROWTH_BASE_RATE,
  incubationEngineGrowthMultiplier,
  SETTLEMENT_BASE_GOLD_PER_MIN,
  SETTLEMENT_GROWTH_RATE_MULT,
  TOWN_BASE_GOLD_PER_MIN,
  TOWN_MODIFIER_AGGREGATE_TYPES,
  townModifierTotalsFromCounts
} from "@border-empires/game-domain";
import { arsenalMultiplierForFactoryCount, townFocusMultipliers, biotaBlend, hasWideSupportRing, isInnerSupportRing, isPreferredSupportTown, townSupportCoinMultiplier, type TownSupportCounts, biotaShareMet, nextTownGrowthUpgrade, resolvedTownCoastal, resolvedTownTerrainProfileId, supportRingCandidates, supportRingRadiusForTier, townTerrainModifiers, wideSupportRingScanRadiusFor, type Tile } from "@border-empires/shared";
import {
  buildConnectedTownNetworkForPlayer,
  enrichTownWithConnectedNetwork,
  firstThreeTownMultipliersForTile,
  type ConnectedTownNetworkEntry
} from "./economy-network/economy-network.js";
import {
  type RuntimeState,
  keyFor,
  parseTown,
  parseStructure,
  toDomainTile,
  snapshotEconomyPlayer
} from "./snapshot-tile-cache.js";
import {
  isCompleteTownSummary,
  resolvedTownPopulation,
  townFoodUpkeepPerMinute,
  townPopulationMultiplier
} from "./snapshot-economy-helpers.js";

export const supportSummaryForTown = (
  tileKey: string,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>
): TownSupportCounts => {
  const [rawX, rawY] = tileKey.split(",");
  const x = Number(rawX);
  const y = Number(rawY);
  const counts: TownSupportCounts = { supportCurrent: 0, supportMax: 0, innerCurrent: 0, innerMax: 0 };
  if (!Number.isInteger(x) || !Number.isInteger(y)) return counts;
  const radius = supportRingRadiusForTier(tilesByKey.get(keyFor(x, y))?.townPopulationTier);
  for (const { tile, dx, dy } of supportRingCandidates(tilesByKey, x, y, radius)) {
    if (tile.terrain !== "LAND") continue;
    if (!supportTileBelongsToTown(tile, x, y, ownerId, tilesByKey)) continue;
    const held = tile.ownerId === ownerId && tile.ownershipState === "SETTLED";
    counts.supportMax += 1;
    if (held) counts.supportCurrent += 1;
    if (isInnerSupportRing(dx, dy)) {
      counts.innerMax += 1;
      if (held) counts.innerCurrent += 1;
    }
  }
  return counts;
};

export const hasSupportedStructure = (
  tileKey: string,
  ownerId: string,
  structureType: string | readonly string[],
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  // §5.4: dormant economicStructure tile keys ("x,y") for this player — see
  // economy-network.ts's hasSupportedStructure (this is the reconnect-path
  // duplicate, operating on wire-shaped RuntimeState tiles instead of
  // DomainTileState).
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set()
): boolean => {
  const [rawX, rawY] = tileKey.split(",");
  const x = Number(rawX);
  const y = Number(rawY);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return false;
  const allowed = Array.isArray(structureType) ? new Set(structureType) : new Set([structureType as string]);
  // Several allowed structure types (Manufactory, Ancillary Depot, Weapons
  // Workshop, etc.) have "same_tile"/"town_support" placementMode
  // (structure-placement-metadata.json) — legal directly on the town's own
  // tile, not just its support ring — see economy-network.ts's
  // countSupportedStructures doc comment for the same dual on-tile +
  // support-ring shape this mirrors. Check the town's own tile first.
  const ownTile = tilesByKey.get(keyFor(x, y));
  if (ownTile && ownTile.ownerId === ownerId && ownTile.ownershipState === "SETTLED") {
    const ownStructure = parseStructure<{ type?: string; status?: string }>(ownTile.economicStructureJson);
    if (
      ownStructure?.status === "active" &&
      ownStructure.type &&
      allowed.has(ownStructure.type) &&
      !dormantEconomicStructureKeys.has(keyFor(x, y))
    ) {
      return true;
    }
  }
  const radius = supportRingRadiusForTier(ownTile?.townPopulationTier);
  for (const { tile } of supportRingCandidates(tilesByKey, x, y, radius)) {
    if (tile.ownerId !== ownerId || tile.ownershipState !== "SETTLED") continue;
    if (!supportTileBelongsToTown(tile, x, y, ownerId, tilesByKey)) continue;
    const structure = parseStructure<{ type?: string; status?: string }>(tile.economicStructureJson);
    if (
      structure?.status === "active" &&
      structure.type &&
      allowed.has(structure.type) &&
      !dormantEconomicStructureKeys.has(keyFor(tile.x, tile.y))
    ) {
      return true;
    }
  }
  return false;
};

/**
 * Counting sibling of hasSupportedStructure above (same wire-shaped
 * RuntimeState tiles) for structures whose bonus stacks per active instance
 * rather than gating on "any one exists" — manufactory-stacking task:
 * Manufactory's town gold production bonus is additive per active Manufactory
 * in the support ring. Mirrors economy-network.ts's DomainTileState
 * countSupportedStructures' dual on-tile + support-ring check (Manufactory and
 * several other TOWN_MODIFIER_AGGREGATE_TYPES members have "same_tile"/
 * "town_support" placementMode and can legally sit directly on the town's
 * own tile — the loop below used to only scan the ring, silently missing an
 * on-tile instance).
 */
export const countSupportedStructures = (
  tileKey: string,
  ownerId: string,
  structureType: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set()
): number => {
  const [rawX, rawY] = tileKey.split(",");
  const x = Number(rawX);
  const y = Number(rawY);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return 0;
  let count = 0;
  const ownTile = tilesByKey.get(keyFor(x, y));
  if (ownTile && ownTile.ownerId === ownerId && ownTile.ownershipState === "SETTLED") {
    const ownStructure = parseStructure<{ type?: string; status?: string }>(ownTile.economicStructureJson);
    if (
      ownStructure?.status === "active" &&
      ownStructure.type === structureType &&
      !dormantEconomicStructureKeys.has(keyFor(x, y))
    ) {
      count += 1;
    }
  }
  const radius = supportRingRadiusForTier(ownTile?.townPopulationTier);
  for (const { tile } of supportRingCandidates(tilesByKey, x, y, radius)) {
    if (tile.ownerId !== ownerId || tile.ownershipState !== "SETTLED") continue;
    if (!supportTileBelongsToTown(tile, x, y, ownerId, tilesByKey)) continue;
    const structure = parseStructure<{ type?: string; status?: string }>(tile.economicStructureJson);
    if (
      structure?.status === "active" &&
      structure.type === structureType &&
      !dormantEconomicStructureKeys.has(keyFor(tile.x, tile.y))
    ) {
      count += 1;
    }
  }
  return count;
};

/**
 * Wire-shaped counterpart of economy-network.ts's
 * supportedConverterGoldPerMinuteForTown (DomainTileState-based, used by
 * player-update-economy.ts's live gold-crediting math) — this one operates
 * on RuntimeState wire tiles, mirroring this file's own hasSupportedStructure/
 * countSupportedStructures loop shape (support-ring only, no on-tile check).
 * Sums the gold/minute of every active EXCHANGE-mode converter in the town's
 * support ring (Manufactory-style attribution: that gold becomes part of this
 * town's own production instead of a separate empire-wide income line), and
 * returns per-type counts alongside the total so townModifierTotalsForTown
 * can surface a "N Aether Condensers -> Sell Off gold" modifier group.
 *
 * Deliberately ignores modeLockedUntil/dormancy shock timers that
 * player-update-economy.ts's live crediting path honors — those are
 * transient (minutes-long) states that would otherwise make this display
 * value flicker independently of the real economy tick; the wire goldPerMinute
 * this feeds is a steady-state display number, not the actual per-tick credit.
 */
export const supportedConverterGoldPerMinute = (
  tileKey: string,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set()
): { total: number; countsByType: Partial<Record<string, number>> } => {
  const [rawX, rawY] = tileKey.split(",");
  const x = Number(rawX);
  const y = Number(rawY);
  if (!Number.isInteger(x) || !Number.isInteger(y)) return { total: 0, countsByType: {} };
  let total = 0;
  const countsByType: Partial<Record<string, number>> = {};
  const radius = supportRingRadiusForTier(tilesByKey.get(keyFor(x, y))?.townPopulationTier);
  for (const { tile } of supportRingCandidates(tilesByKey, x, y, radius)) {
    if (tile.ownerId !== ownerId || tile.ownershipState !== "SETTLED") continue;
    if (!supportTileBelongsToTown(tile, x, y, ownerId, tilesByKey)) continue;
    const structure = parseStructure<{ type?: string; status?: string; converterMode?: string }>(tile.economicStructureJson);
    const neighborKey = keyFor(tile.x, tile.y);
    if (!structure?.type || structure.status !== "active" || dormantEconomicStructureKeys.has(neighborKey)) continue;
    const amountPerMinute = converterExchangeGoldPerMinute(structure.type, structure.converterMode);
    if (amountPerMinute <= 0) continue;
    total += amountPerMinute;
    countsByType[structure.type] = (countsByType[structure.type] ?? 0) + 1;
  }
  return { total, countsByType };
};

const clearingHouseSourceTownNames = (
  tileKey: string,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  townNetwork?: ReadonlyMap<string, ConnectedTownNetworkEntry>,
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set()
): string[] =>
  [tileKey, ...(townNetwork?.get(tileKey)?.connectedClearingHouseKeys ?? [])].flatMap((sourceKey) =>
    hasSupportedStructure(sourceKey, ownerId, "CLEARING_HOUSE", tilesByKey, dormantEconomicStructureKeys)
      ? [tilesByKey.get(sourceKey) ? parseTown(tilesByKey.get(sourceKey)!)?.name ?? `town at ${sourceKey}` : `town at ${sourceKey}`]
      : []
  );

export const supportTileBelongsToTown = (
  supportTile: RuntimeState["tiles"][number],
  townX: number,
  townY: number,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>
): boolean => {
  let assignedTown: RuntimeState["tiles"][number] | undefined;
  let assignedDistance = 0;
  // See the matching comment in economy-network-support-ring.ts's
  // supportTileBelongsToTown -- only scan the wider distance-2 shell when
  // supportTile is actually within range of one of this player's real
  // GREAT_CITY/METROPOLIS towns, not merely because they own one somewhere.
  const scanRadius = wideSupportRingScanRadiusFor(
    tilesByKey,
    ownerId,
    supportTile.x,
    supportTile.y,
    (t) => (t.ownershipState === "SETTLED" && Boolean(t.townType) && hasWideSupportRing(t.townPopulationTier) ? t.ownerId : undefined)
  );
  for (const { tile: candidate, dx, dy } of supportRingCandidates(tilesByKey, supportTile.x, supportTile.y, scanRadius)) {
    if (candidate.ownerId !== ownerId || candidate.ownershipState !== "SETTLED") continue;
    if (!candidate.townType || candidate.townPopulationTier === "SETTLEMENT") continue;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    if (distance > supportRingRadiusForTier(candidate.townPopulationTier)) continue;
    if (isPreferredSupportTown({ x: candidate.x, y: candidate.y, distance }, assignedTown && { x: assignedTown.x, y: assignedTown.y, distance: assignedDistance })) {
      assignedTown = candidate;
      assignedDistance = distance;
    }
  }
  return assignedTown?.x === townX && assignedTown.y === townY;
};

// Unified building modifier display (stage 2, widened): the actual bucketing
// math (which types aggregate, how per-copy counts turn into a stat total)
// lives in game-domain's townModifierTotalsFromCounts — this function's only
// job is deriving this town's own per-type counts from the support ring.
// Do not reimplement the aggregation math here; it used to be duplicated
// between this file and the gateway's tile-detail-snapshot.ts (the separate
// REQUEST_TILE_DETAIL path), and the gateway's copy was simply missing,
// which is exactly why the aggregate never reached the tile popup at all.
const CONVERTER_TOWN_MODIFIER_TYPE_SET = new Set<string>(CONVERTER_TOWN_MODIFIER_AGGREGATE_TYPES);

const townModifierTotalsForTown = (
  tileKey: string,
  ownerId: string,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  dormantEconomicStructureKeys: ReadonlySet<string>,
  clearingHouseActive: boolean,
  // EXCHANGE-mode-filtered per-type converter counts (supportedConverterGoldPerMinute's
  // countsByType) — a plain countSupportedStructures count would include
  // REFINE-mode copies too, which earn no gold and shouldn't show a "Sell Off
  // gold" line.
  converterCountsByType: Partial<Record<string, number>> = {},
  clearingHouseUpliftMult = 1
): NonNullable<Tile["town"]>["townModifierTotals"] => {
  const countsByType: Partial<Record<(typeof TOWN_MODIFIER_AGGREGATE_TYPES)[number], number>> = {};
  for (const type of TOWN_MODIFIER_AGGREGATE_TYPES) {
    countsByType[type] = CONVERTER_TOWN_MODIFIER_TYPE_SET.has(type)
      ? converterCountsByType[type] ?? 0
      : countSupportedStructures(tileKey, ownerId, type, tilesByKey, dormantEconomicStructureKeys);
  }
  return townModifierTotalsFromCounts(countsByType, { clearingHouseActive, clearingHouseUpliftMult });
};

export const buildTownSummary = (
  tile: RuntimeState["tiles"][number],
  player: RuntimeState["players"][number] | undefined,
  tilesByKey: ReadonlyMap<string, RuntimeState["tiles"][number]>,
  fedTownKeys: ReadonlySet<string>,
  refreshCompleteTownSummary: boolean,
  townNetwork?: ReadonlyMap<string, ConnectedTownNetworkEntry>,
  firstThreeTownKeys?: ReadonlySet<string>,
  nearbyWarTownKeys?: ReadonlySet<string>,
  // §5.4: dormant economicStructure tile keys ("x,y") for this player — a
  // dormant Manufactory/Bank/Trade Nexus/Clearing House/Incubation Engine stops granting
  // its bonus.
  dormantEconomicStructureKeys: ReadonlySet<string> = new Set(),
  // The next-tier quote costs a Census Hall ring scan; paths that drop it (economy totals, the shared snapshot) skip it.
  includeTierUpgradeQuote = true
): Tile["town"] | undefined => {
  const partial = parseTown(tile);
  const townType = partial?.type ?? tile.townType;
  if (!partial && !townType) return undefined;
  const tileKey = keyFor(tile.x, tile.y);
  const populationTier = partial?.populationTier ?? tile.townPopulationTier ?? "SETTLEMENT";
  const authoritativeTown = {
    ...(partial ?? {}),
    ...(tile.townName ? { name: tile.townName } : {}),
    ...(townType ? { type: townType } : {}),
    populationTier
  };
  const networkTown = enrichTownWithConnectedNetwork(toDomainTile(tile, authoritativeTown), townNetwork);
  const townPartial = networkTown ? { ...authoritativeTown, ...networkTown } : authoritativeTown;
  const hasCompleteAuthoritativeTown = isCompleteTownSummary(townPartial);
  const captureShockUntil = typeof townPartial.captureShockUntil === "number" ? townPartial.captureShockUntil : undefined;
  const isInCaptureShock = typeof captureShockUntil === "number" && captureShockUntil > Date.now();
  if (!refreshCompleteTownSummary && hasCompleteAuthoritativeTown && !isInCaptureShock) return townPartial;
  const isSettlement = populationTier === "SETTLEMENT";
  const support = tile.ownerId && tile.ownershipState === "SETTLED" && !isSettlement
    ? supportSummaryForTown(tileKey, tile.ownerId, tilesByKey)
    : { supportCurrent: 0, supportMax: 0, innerCurrent: 0, innerMax: 0 };
  const isFed = tile.ownerId ? fedTownKeys.has(tileKey) : false;
  const manufactoryCount = tile.ownerId ? countSupportedStructures(tileKey, tile.ownerId, "MANUFACTORY", tilesByKey, dormantEconomicStructureKeys) : 0;
  const hasManufactory = manufactoryCount > 0;
  const hasIncubationEngine = Boolean(tile.ownerId && hasSupportedStructure(tileKey, tile.ownerId, "INCUBATION_ENGINE", tilesByKey, dormantEconomicStructureKeys));
  // Incubation Engine grants an instant one-time population burst
  // on completion (INCUBATION_ENGINE_INSTANT_POPULATION_BURST,
  // runtime-structure-command-handlers.ts) PLUS a flat ongoing growth-rate
  // multiplier (INCUBATION_ENGINE_ONGOING_GROWTH_MULT) — see incubationEngineGrowthMultiplier's
  // doc comment in server-game-constants.ts for the full history.
  const incubationEngineGrowthMult = incubationEngineGrowthMultiplier(hasIncubationEngine);
  const clearingHouseTownNames = tile.ownerId ? clearingHouseSourceTownNames(tileKey, tile.ownerId, tilesByKey, townNetwork, dormantEconomicStructureKeys) : [], clearingHouseActive = clearingHouseTownNames.length > 0;
  const incomeMultiplier = player?.incomeMultiplier ?? 1;
  const economyPlayer = snapshotEconomyPlayer(player);
  // See firstThreeTownMultipliersForTile's own doc comment: every consumer
  // of Mercantile Charter's first-three-towns bonus (both the real gold/
  // growth math and the wire display fields below) goes through this one
  // function so the two can't drift out of sync again.
  const { goldMult: firstThreeTownMult, popGrowthMult: firstThreeTownPopGrowthMult } = economyPlayer
    ? firstThreeTownMultipliersForTile(economyPlayer, firstThreeTownKeys, tileKey)
    : { goldMult: 1, popGrowthMult: 1 };
  const terrainProfileId = resolvedTownTerrainProfileId(townPartial.terrainProfile, tile.landBiome);
  const coastal = resolvedTownCoastal(townPartial.terrainProfile, tile.landBiome, townPartial.coastal);
  const terrain = townTerrainModifiers(terrainProfileId, coastal);
  const baseGoldPerMinute = (isSettlement ? SETTLEMENT_BASE_GOLD_PER_MIN : TOWN_BASE_GOLD_PER_MIN) * terrain.goldMultiplier;
  // Aether Condenser/Titanium Works/Umbrite Works (and Advanced tiers) built
  // in this town's support ring: like Manufactory, their EXCHANGE-mode gold
  // becomes part of THIS town's own production instead of separate empire
  // income — see supportedConverterGoldPerMinute above. Excluded for
  // SETTLEMENT-tier towns, matching the Manufactory flat bonus's own gate
  // (isSettlement returns before either bonus is ever added).
  const converterSupport =
    tile.ownerId && tile.ownershipState === "SETTLED" && !isSettlement
      ? supportedConverterGoldPerMinute(tileKey, tile.ownerId, tilesByKey, dormantEconomicStructureKeys)
      : { total: 0, countsByType: {} };
  // Town focus (docs/town-focus-plan.md) scales the town's whole Coin, as townGoldPerMinuteForPlayer does.
  const focus = townFocusMultipliers(townPartial);
  const goldPerMinute = focus.coin * (
    !tile.ownerId || tile.ownershipState !== "SETTLED"
      ? 0
      : isSettlement
        ? baseGoldPerMinute * incomeMultiplier * PASSIVE_INCOME_MULT
        : !isFed
          ? 0
          : (
              TOWN_BASE_GOLD_PER_MIN * terrain.goldMultiplier *
              // Base from the inner ring, tier bonus from the outer (town-support-coin.ts); a short City+ earns part of
              // its tier's coin (biota-town-output.ts), as the live path does.
              townSupportCoinMultiplier(support, townPopulationMultiplier("TOWN"), biotaBlend(townPopulationMultiplier("TOWN"), townPopulationMultiplier(populationTier), biotaShareMet(player?.manpowerBreakdown?.biotaTowns?.find((entry) => entry.tileKey === tileKey)))) *
              (1 + (townPartial.connectedTownBonus ?? 0)) *
              manufactoryGoldProductionMultiplier(manufactoryCount, clearingHouseActive, economyPlayer ? multiplicativeEffectForPlayer(economyPlayer, "clearingHouseUpliftMult") : 1) *
              firstThreeTownMult *
              incomeMultiplier *
              PASSIVE_INCOME_MULT
            ) + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN * manufactoryCount + converterSupport.total);
  const populationView = resolvedTownPopulation(townPartial, tile.x, tile.y, populationTier);
  if (!populationView && !hasCompleteAuthoritativeTown) return undefined;
  const population = populationView?.population ?? townPartial.population!;
  const maxPopulation = populationView?.maxPopulation ?? townPartial.maxPopulation!;
  const logisticFactor = 1 - population / Math.max(1, maxPopulation);
  const hasNearbyWar = nearbyWarTownKeys?.has(tileKey) ?? false;
  const hasLongPeace = !hasNearbyWar && (
    !townPartial.nearbyWarLastAt || Date.now() - townPartial.nearbyWarLastAt >= LONG_PEACE_MS
  );
  const naturalGrowth =
    !tile.ownerId || tile.ownershipState !== "SETTLED" || !isFed || logisticFactor <= 0
      ? 0
      : population *
        POPULATION_GROWTH_BASE_RATE *
        (populationTier === "SETTLEMENT" ? SETTLEMENT_GROWTH_RATE_MULT : 1) *
        incubationEngineGrowthMult *
        firstThreeTownPopGrowthMult *
        (hasLongPeace ? LONG_PEACE_GROWTH_MULT : 1) *
        focus.growth *
        logisticFactor;
  // The population-growth tick stamps the rate it actually applied
  // (runtime-population-growth.ts), which also folds in the owner's
  // empire-integrity multiplier this snapshot path can't see. Prefer it
  // whenever the town is growing so every surface shows the real rate;
  // the recompute stays as the fallback for a not-yet-ticked town.
  const tickAppliedGrowth = townPartial.populationGrowthPerMinute;
  const growingGrowth = typeof tickAppliedGrowth === "number" && Number.isFinite(tickAppliedGrowth) && tickAppliedGrowth > 0 ? tickAppliedGrowth : naturalGrowth;
  // A nearby-war pause stops growth in the tick, so it reads 0 here too.
  const baseGrowth = isInCaptureShock || hasNearbyWar || naturalGrowth <= 0 ? 0 : growingGrowth;
  // Modifier precedence:
  //   1. Recently captured (capture-shock smoke is active even when growth is
  //      already zero, so surface the blocker explicitly instead of falling
  //      through to stale long-peace copy).
  //   2. Nearby war (negative — 60-min stamped pause from recent nearby combat).
  //   3. Long time peace (positive — 24 h of no nearby combat near this town).
  const growthModifiers = isInCaptureShock
    ? [{ label: "Recently captured" as const, deltaPerMinute: -Number(naturalGrowth.toFixed(4)) }]
    : hasNearbyWar && naturalGrowth > 0
      ? [{ label: "Nearby war" as const, deltaPerMinute: -Number(naturalGrowth.toFixed(4)) }]
      : hasLongPeace && baseGrowth > 0
        ? [{
            label: "Long time peace" as const,
            deltaPerMinute: Number((baseGrowth * (1 - 1 / LONG_PEACE_GROWTH_MULT)).toFixed(4))
          }]
        : [];
  const nextPopulationTierUpgrade = includeTierUpgradeQuote && tile.ownerId && tile.ownershipState === "SETTLED"
    ? nextTownGrowthUpgrade(populationTier, population, hasSupportedStructure(tileKey, tile.ownerId, "CENSUS_HALL", tilesByKey))
    : undefined;
  const townModifierTotals =
    tile.ownerId && tile.ownershipState === "SETTLED" && !isSettlement
      ? townModifierTotalsForTown(tileKey, tile.ownerId, tilesByKey, dormantEconomicStructureKeys, clearingHouseActive, converterSupport.countsByType, economyPlayer ? multiplicativeEffectForPlayer(economyPlayer, "clearingHouseUpliftMult") : 1)
      : undefined;
  const titaniumFactoryCount = tile.ownerId ? countSupportedStructures(tileKey, tile.ownerId, "TITANIUM_WEAPONS_FACTORY", tilesByKey, dormantEconomicStructureKeys) : 0;
  const umbriteFactoryCount = tile.ownerId ? countSupportedStructures(tileKey, tile.ownerId, "UMBRITE_WEAPONS_FACTORY", tilesByKey, dormantEconomicStructureKeys) : 0;
  const arsenalFactoryCount = titaniumFactoryCount + umbriteFactoryCount;
  return {
    ...(townPartial.name ? { name: townPartial.name } : {}),
    type: townType!,
    terrainProfile: terrain.id,
    ...(terrain.coastal ? { coastal: true } : {}),
    ...(arsenalFactoryCount > 0 ? {
      arsenalFactoryCount,
      arsenalTitaniumFactoryCount: titaniumFactoryCount,
      arsenalUmbriteFactoryCount: umbriteFactoryCount,
      arsenalMultiplier: arsenalMultiplierForFactoryCount(arsenalFactoryCount),
      arsenalNextMultiplier: arsenalMultiplierForFactoryCount(arsenalFactoryCount + 1)
    } : {}),
    baseGoldPerMinute: Number(baseGoldPerMinute.toFixed(4)),
    supportCurrent: support.supportCurrent,
    supportMax: support.supportMax,
    supportInnerCurrent: support.innerCurrent,
    supportInnerMax: support.innerMax,
    goldPerMinute: Number(goldPerMinute.toFixed(6)),
    isFed,
    population,
    maxPopulation,
    populationGrowthPerMinute: Number(baseGrowth.toFixed(4)),
    populationTier,
    connectedTownCount: typeof townPartial.connectedTownCount === "number" ? townPartial.connectedTownCount : 0,
    connectedTownBonus: typeof townPartial.connectedTownBonus === "number" ? townPartial.connectedTownBonus : 0,
    ...(Array.isArray(townPartial.connectedTownNames) ? { connectedTownNames: townPartial.connectedTownNames } : {}),
    ...(Array.isArray(townPartial.tradeNexusTownNames) ? { tradeNexusTownNames: townPartial.tradeNexusTownNames } : {}),
    // Mercantile Charter (and any future firstThreeTowns* domain/tech):
    // firstThreeTownMult/firstThreeTownPopGrowthMult are already folded into
    // goldPerMinute/populationGrowthPerMinute above, but were never surfaced
    // on the wire object itself, so the tile overview's modifier list
    // (client-tile-overview-modifiers.ts) had no way to show the player
    // *why* one of their first three towns produces/grows faster than the
    // others — the bonus was applying invisibly. Only sent when active.
    ...(firstThreeTownMult !== 1 ? { firstThreeTownGoldMult: firstThreeTownMult } : {}),
    ...(firstThreeTownPopGrowthMult !== 1 ? { firstThreeTownPopGrowthMult } : {}),
    hasManufactory,
    manufactoryActive: hasManufactory && isFed,
    manufactoryCount,
    hasIncubationEngine,
    incubationEngineActive: hasIncubationEngine,
    ...(clearingHouseActive ? { hasClearingHouse: true, clearingHouseActive: true, clearingHouseTownNames } : {}),
    foodUpkeepPerMinute: townFoodUpkeepPerMinute(populationTier),
    ...(typeof captureShockUntil === "number" ? { captureShockUntil } : {}),
    ...(typeof townPartial.populationBeforeCapture === "number" ? { populationBeforeCapture: townPartial.populationBeforeCapture } : {}),
    ...(typeof townPartial.forcedAncillarificationCooldownUntil === "number" ? { forcedAncillarificationCooldownUntil: townPartial.forcedAncillarificationCooldownUntil } : {}),
    ...(townPartial.focus ? { focus: townPartial.focus } : {}),
    ...(townPartial.pendingFocus && typeof townPartial.pendingFocusAt === "number" ? { pendingFocus: townPartial.pendingFocus, pendingFocusAt: townPartial.pendingFocusAt } : {}),
    ...(typeof townPartial.focusLockedUntil === "number" ? { focusLockedUntil: townPartial.focusLockedUntil } : {}),
    ...(growthModifiers.length > 0 ? { growthModifiers } : {}),
    ...(nextPopulationTierUpgrade ? { nextPopulationTierUpgrade } : {}),
    ...(townModifierTotals && townModifierTotals.length > 0 ? { townModifierTotals } : {})
  };
};

export { buildConnectedTownNetworkForPlayer };
