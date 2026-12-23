import type { SimulationEvent } from "@border-empires/sim-protocol";
import { townWithFreshIsFed } from "./town-fed-heal/town-fed-heal.js";
import { EMPIRE_INTEGRITY_ENABLED, empireIntegrity, integrityGrowthMult, townFocusMultipliers, type BiotaTownSupply } from "@border-empires/shared";
import { biotaCoinRefreshFor } from "./biota-coin-refresh/biota-coin-refresh.js";
import {
  LONG_PEACE_GROWTH_MULT,
  LONG_PEACE_MS,
  NEARBY_WAR_PAUSE_MS,
  NEARBY_WAR_RADIUS,
  POPULATION_GROWTH_BASE_RATE,
  incubationEngineGrowthMultiplier,
  townSizeGrowthRateMult,
  type DomainTileState
} from "@border-empires/game-domain";
import { buildFedTownKeys, hasSupportedStructure } from "./player-update-economy/player-update-economy.js";
import { firstThreeTownKeysForPlayer, firstThreeTownsPopulationGrowthMultiplierForPlayer } from "./economy-network/economy-network.js";
import type { RuntimePlayer, SimulationTileWireDelta } from "./runtime-types.js";
import type { PlayerRuntimeSummary } from "./player-runtime-summary.js";
import type { CombatLockTileReader } from "./combat-lock-index/combat-lock-index.js";
import { additiveEffectForPlayer } from "./tech-domain-bridge/tech-domain-bridge.js";

export function incubationEngineGrowthMultForTile(input: {
  tile: DomainTileState;
  playerId: string;
  tiles: ReadonlyMap<string, DomainTileState>;
  // §5.4: dormant economicStructure tile keys ("x,y") for this player — a
  // dormant Incubation Engine stops granting its growth bonus.
  dormantEconomicStructureKeys?: ReadonlySet<string>;
}): number {
  const dormantEconomicStructureKeys = input.dormantEconomicStructureKeys ?? new Set<string>();
  const hasIncubationEngine = hasSupportedStructure(input.playerId, input.tile, "INCUBATION_ENGINE", input.tiles, false, dormantEconomicStructureKeys);
  return incubationEngineGrowthMultiplier(hasIncubationEngine);
}

/** Empire-integrity growth multiplier per player, or undefined while the integrity system is off. Moved out of runtime.ts. */
export const integrityGrowthMultSource = (
  metricsFor: (playerId: string) => { T: number; Ts: number; Es: number }
): ((playerId: string) => number) | undefined =>
  EMPIRE_INTEGRITY_ENABLED ? (playerId) => { const metrics = metricsFor(playerId); return integrityGrowthMult(empireIntegrity(metrics.T, metrics.Es, metrics.Ts)); } : undefined;

export function tickPopulationGrowth(input: {
  nowMs: number;
  players: ReadonlyMap<string, RuntimePlayer>;
  tiles: ReadonlyMap<string, DomainTileState>;
  locksByTile: CombatLockTileReader;
  townLastGrowthTickAtByKey: Map<string, number>;
  summaryForPlayer: (playerId: string) => PlayerRuntimeSummary;
  // Stores a changed town tile everywhere the runtime keeps tile state: the
  // live map, the snapshot tile cache checkpoints save from, and the delta
  // stringify cache. Writing only the live map lost every minute of growth on
  // the next deploy (the shutdown checkpoint saved the stale cached town).
  writeTile: (tileKey: string, tile: DomainTileState) => void;
  emitEvent: (event: SimulationEvent) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
  invalidateEconomyCachesForPlayer: (playerId: string) => void;
  integrityGrowthMultForPlayer?: ((playerId: string) => number) | undefined;
  // §5.4: which of this player's towns have a dormant FOOD slot right now
  // (Runtime.foodDormantTownKeysForPlayer) — replaces the old stockpile-based
  // fed check (there's only one food mechanic now: slots).
  foodDormantTownKeysForPlayer: (playerId: string) => ReadonlySet<string>;
  // §5.4: dormant economicStructure tile keys ("x,y") for this player
  // (Runtime.dormantEconomicStructureKeysForPlayer) — a dormant Incubation Engine/Seed
  // Incubation Engine doesn't grant its growth bonus.
  dormantEconomicStructureKeysForPlayer: (playerId: string) => ReadonlySet<string>;
  /** The player's sedative biota allocation; a town whose share changed is re-pushed so its Coin stays current. */
  biotaTownSupplyForPlayer?: (playerId: string) => ReadonlyMap<string, BiotaTownSupply> | undefined;
}): {
  growthStalledNoFood: number;
  townsGrown: number;
  townsSkippedWar: number;
  townsSkippedCaptureShock: number;
  townsSkippedUnfed: number;
  townsSkippedLogisticCap: number;
  townsSkippedWorldbreaker: number;
  playersSkippedNoFedTowns: number;
  playerDiag: Map<string, { grown: number; stalledFood: number; war: number; shock: number; unfed: number; logisticCap: number; totalTowns: number }>;
} {
  // Players whose derived economy caches must be dropped this tick. Only the
  // isFed self-heal below qualifies: the economy snapshot / tile-yield
  // context read a town's populationTier and isFed, never its raw
  // `population`, and the war-pause fields are growth-only. Invalidating on
  // every grown town (as this used to) forced a full O(settled tiles)
  // economy + town-network rebuild on the next passive-income tick for every
  // player with a growing town, i.e. every minute for every large empire
  // (2026-09-17 prod CPU-throttle incident).
  const dirtyPlayerIds = new Set<string>();
  const biotaRefresh = biotaCoinRefreshFor(input.townLastGrowthTickAtByKey);
  let growthStalledNoFood = 0;
  let townsGrown = 0;
  let townsSkippedWar = 0;
  let townsSkippedCaptureShock = 0;
  let townsSkippedUnfed = 0;
  let townsSkippedLogisticCap = 0;
  let townsSkippedWorldbreaker = 0;
  let playersSkippedNoFedTowns = 0;
  const playerDiag = new Map<string, { grown: number; stalledFood: number; war: number; shock: number; unfed: number; logisticCap: number; totalTowns: number }>();
  const attackCoords: number[] = [];
  const seenLockCommandIds = new Set<string>();
  for (const lock of input.locksByTile.values()) {
    if (seenLockCommandIds.has(lock.commandId)) continue;
    seenLockCommandIds.add(lock.commandId);
    if (lock.actionType !== "ATTACK") continue;
    for (const lockedKey of [lock.originKey, lock.targetKey]) {
      const comma = lockedKey.indexOf(",");
      if (comma > 0) {
        attackCoords.push(Number(lockedKey.slice(0, comma)), Number(lockedKey.slice(comma + 1)));
      }
    }
  }

  for (const player of input.players.values()) {
    // Citadel Reserves (AFC Bastion I): this House's towns keep growing through nearby fighting.
    const growsThroughWar = additiveEffectForPlayer(player, "townGrowthIgnoresNearbyWar") > 0;
    if (player.id.startsWith("barbarian-")) continue;
    const summary = input.summaryForPlayer(player.id);
    const ownedTowns = summary.ownedTownTierByTile;
    if (ownedTowns.size === 0) continue;

    const fedTownKeys = buildFedTownKeys(
      player.id,
      summary,
      input.tiles,
      input.foodDormantTownKeysForPlayer(player.id)
    );
    const dormantEconomicStructureKeys = input.dormantEconomicStructureKeysForPlayer(player.id);
    if (fedTownKeys.size === 0) {
      playersSkippedNoFedTowns += 1;
      playerDiag.set(player.id, { grown: 0, stalledFood: 0, war: 0, shock: 0, unfed: ownedTowns.size, logisticCap: 0, totalTowns: ownedTowns.size });
      // Still self-heal isFed here before skipping: an empire whose only town went short read "Fed, +16/day"
      // on the town card beside Economy's "Short 2" for as long as nothing else touched that tile (playtest 2026-11-28).
      const healedDeltas: ReturnType<typeof input.tileDeltaFromState>[] = [];
      for (const tileKey of ownedTowns.keys()) {
        const tile = input.tiles.get(tileKey);
        const healedTown = tile?.town && tile.ownershipState === "SETTLED" ? townWithFreshIsFed(tile.town, false) : undefined;
        if (!tile || !healedTown) continue;
        const healedTile = { ...tile, town: healedTown };
        input.writeTile(tileKey, healedTile);
        healedDeltas.push(input.tileDeltaFromState(healedTile));
        dirtyPlayerIds.add(player.id);
      }
      if (healedDeltas.length > 0) {
        input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `population-growth-tick:${player.id}:${input.nowMs}`, playerId: player.id, tileDeltas: healedDeltas });
      }
      continue;
    }

    // Only compute first-three-town keys if the player has a domain that grants
    // firstThreeTownsPopulationGrowthMult. Without such a domain the multiplier
    // is 1.0 and the key set has no effect — skip the O(towns) sort entirely.
    const firstThreePopMult = firstThreeTownsPopulationGrowthMultiplierForPlayer(player);
    const firstThreeKeys = firstThreePopMult !== 1
      ? firstThreeTownKeysForPlayer(player.id, ownedTowns.entries(), player)
      : new Set<string>();
    const integrityGrowthMult = input.integrityGrowthMultForPlayer?.(player.id) ?? 1;

    // Accumulate all tile deltas for this player and emit ONE batch event per
    // player instead of one per town. Reduces ~50 event pipeline calls to ~6.
    const playerTileDeltas: ReturnType<typeof input.tileDeltaFromState>[] = [];
    // Tracks the index within playerTileDeltas of this tick's delta for a
    // given tileKey, so a town that mutates more than once in one iteration
    // (e.g. isFed self-heal followed by a war-pause or growth update)
    // overwrites its earlier delta instead of appending a second, stale one.
    const playerTileDeltaIndexByKey = new Map<string, number>();
    const recordTileDelta = (tileKey: string, tile: DomainTileState): void => {
      const delta = input.tileDeltaFromState(tile);
      const existingIndex = playerTileDeltaIndexByKey.get(tileKey);
      if (existingIndex !== undefined) {
        playerTileDeltas[existingIndex] = delta;
      } else {
        playerTileDeltaIndexByKey.set(tileKey, playerTileDeltas.length);
        playerTileDeltas.push(delta);
      }
    };

    const biota = input.biotaTownSupplyForPlayer?.(player.id);
    let biotaShifted = false;
    const pDiag = { grown: 0, stalledFood: 0, war: 0, shock: 0, unfed: 0, logisticCap: 0, totalTowns: 0 };
    let pHadEligibleTown = false;

    for (const tileKey of ownedTowns.keys()) {
      const tile = input.tiles.get(tileKey);
      if (!tile?.town || tile.ownershipState !== "SETTLED") continue;
      let town = tile.town;
      pDiag.totalTowns += 1;
      // A town focus picked since the last tick is applied right after this tick (town-focus-promotion.ts). A town
      // skipped below keeps its old growth clock and is paid the whole stall on its first growing tick, so restart
      // the clock now: otherwise a focus switched just before a stall ends would be paid for time before it applied.
      const restartClockForFocus = (): void => {
        if (town.pendingFocus !== undefined) input.townLastGrowthTickAtByKey.set(tileKey, input.nowMs);
      };
      // §5.4 self-heal: a town's own persisted isFed only ever gets
      // refreshed as a side effect of some OTHER mutation touching this
      // exact tile (build/upgrade/capture/etc, via
      // enrichTileWithTownContext) -- it's never proactively re-pushed when
      // the shared FOOD-slot dormancy set shifts for a reason elsewhere in
      // the empire (e.g. settling a second town pushes total FOOD demand
      // over supply). This tick already recomputes fedTownKeys fresh for
      // every owned town regardless of whether growth itself applies, so
      // piggyback on it to keep isFed itself honest -- otherwise a town the
      // dormancy engine just marked unfed can silently keep showing fed
      // (and vice versa) until something unrelated happens to touch its
      // tile or the player reconnects.
      const healedTown = townWithFreshIsFed(town, fedTownKeys.has(tileKey));
      if (healedTown) {
        town = healedTown;
        const healedTile = { ...tile, town };
        input.writeTile(tileKey, healedTile);
        recordTileDelta(tileKey, healedTile);
        dirtyPlayerIds.add(player.id);
      }
      if (biotaRefresh.changed(tileKey, biota?.get(tileKey))) {
        // Re-stamped with the current share on emission; the cached tile-yield context must not hold the old one.
        if (!biotaShifted) input.invalidateEconomyCachesForPlayer(player.id);
        biotaShifted = true;
        recordTileDelta(tileKey, { ...tile, town });
      }
      // Hit by a Worldbreaker Shot: never grows again this season (worldbreaker-blast.ts).
      if (town.growthEndedByWorldbreaker) {
        townsSkippedWorldbreaker += 1;
        continue;
      }
      if (typeof town.captureShockUntil === "number" && town.captureShockUntil > input.nowMs) {
        pDiag.shock += 1;
        townsSkippedCaptureShock += 1;
        restartClockForFocus();
        continue;
      }
      if (!fedTownKeys.has(tileKey)) {
        pDiag.unfed += 1;
        townsSkippedUnfed += 1;
        restartClockForFocus();
        continue;
      }
      if (typeof town.population !== "number" || typeof town.maxPopulation !== "number") {
        restartClockForFocus();
        continue;
      }

      let isNearActiveWar = false;
      for (let i = 0; !growsThroughWar && i < attackCoords.length; i += 2) {
        if (
          Math.abs(tile.x - (attackCoords[i] as number)) <= NEARBY_WAR_RADIUS &&
          Math.abs(tile.y - (attackCoords[i + 1] as number)) <= NEARBY_WAR_RADIUS
        ) {
          isNearActiveWar = true;
          break;
        }
      }
      if (isNearActiveWar) {
        const pausedUntil = input.nowMs + NEARBY_WAR_PAUSE_MS;
        if ((town.nearbyWarPausedUntil ?? 0) < pausedUntil) {
          const updatedTown = { ...town, nearbyWarPausedUntil: pausedUntil, nearbyWarLastAt: input.nowMs, populationGrowthPerMinute: 0 };
          const updatedTile = { ...tile, town: updatedTown };
          input.writeTile(tileKey, updatedTile);
          recordTileDelta(tileKey, updatedTile);
        }
        input.townLastGrowthTickAtByKey.set(tileKey, input.nowMs);
        pDiag.war += 1;
        townsSkippedWar += 1;
        continue;
      }
      if (!growsThroughWar && typeof town.nearbyWarPausedUntil === "number" && town.nearbyWarPausedUntil > input.nowMs) {
        input.townLastGrowthTickAtByKey.set(tileKey, input.nowMs);
        pDiag.war += 1;
        townsSkippedWar += 1;
        continue;
      }

      const logisticFactor = 1 - town.population / Math.max(1, town.maxPopulation);
      if (logisticFactor <= 0) {
        pDiag.logisticCap += 1;
        townsSkippedLogisticCap += 1;
        restartClockForFocus();
        continue;
      }

      const incubationEngineGrowthMult = incubationEngineGrowthMultForTile({ tile, playerId: player.id, tiles: input.tiles, dormantEconomicStructureKeys });
      const firstThreeMult = firstThreeKeys.has(tileKey) ? firstThreePopMult : 1;
      const hasLongPeace = !town.nearbyWarLastAt || input.nowMs - town.nearbyWarLastAt >= LONG_PEACE_MS;
      const longPeaceMult = hasLongPeace ? LONG_PEACE_GROWTH_MULT : 1;
      const sizeRateMult = townSizeGrowthRateMult(town.populationTier, town.population);
      const lastTick = input.townLastGrowthTickAtByKey.get(tileKey) ?? input.nowMs;
      const elapsedMinutes = (input.nowMs - lastTick) / 60_000;
      if (elapsedMinutes <= 0) {
        input.townLastGrowthTickAtByKey.set(tileKey, input.nowMs);
        continue;
      }

      const growthPerMinute =
        town.population *
        POPULATION_GROWTH_BASE_RATE *
        sizeRateMult *
        incubationEngineGrowthMult *
        firstThreeMult *
        longPeaceMult *
        integrityGrowthMult *
        townFocusMultipliers(town).growth *
        logisticFactor;
      const growth = growthPerMinute * elapsedMinutes;
      if (growth <= 0) continue;

      const newPopulation = Math.min(town.maxPopulation, town.population + growth);
      const { nearbyWarPausedUntil: _clearPause, ...townWithoutPause } = town;
      // Stamp the rate this tick actually applied. This delta (sent every
      // tick for every growing town) replaces the client's whole town
      // summary, so a stored record without the rate made the client's
      // town overview read "0.00/m — growth paused" until its next
      // tile-detail fetch.
      const updatedTown = { ...townWithoutPause, population: newPopulation, populationGrowthPerMinute: Number(growthPerMinute.toFixed(4)) };
      const updatedTile = { ...tile, town: updatedTown };
      input.writeTile(tileKey, updatedTile);
      input.townLastGrowthTickAtByKey.set(tileKey, input.nowMs);
      recordTileDelta(tileKey, updatedTile);
      pDiag.grown += 1;
      townsGrown += 1;
      pHadEligibleTown = true;
    }

    // Only record diagnostic for players where eligible towns existed but nothing grew.
    // Healthy players (all grew, or only skipped for war/shock/logistic cap) are excluded
    // to avoid allocating Map entries on every tick for every player.
    if (pHadEligibleTown && pDiag.grown === 0) {
      playerDiag.set(player.id, pDiag);
    }

    // Emit one batched event for all of this player's town changes this tick.
    if (playerTileDeltas.length > 0) {
      input.emitEvent({
        eventType: "TILE_DELTA_BATCH",
        commandId: `population-growth-tick:${player.id}:${input.nowMs}`,
        playerId: player.id,
        tileDeltas: playerTileDeltas
      });
    }
  }

  for (const playerId of dirtyPlayerIds) input.invalidateEconomyCachesForPlayer(playerId);
  return {
    growthStalledNoFood,
    townsGrown,
    townsSkippedWar,
    townsSkippedCaptureShock,
    townsSkippedUnfed,
    townsSkippedLogisticCap,
    townsSkippedWorldbreaker,
    playersSkippedNoFedTowns,
    playerDiag
  };
}
