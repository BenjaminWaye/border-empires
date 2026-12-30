import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY, type AutoSettlePrefs, type ResourceSlotSources, type SlotResource, type Terrain, type Tile } from "@border-empires/shared";
import type { DomainTileState, PlayerEventLogEntry } from "@border-empires/game-domain";
import type { EconomyPlayer } from "./economy-network/economy-network.js";
import type { DormantStructureDetail, ResourceSlotDormancy } from "./resource-slot-view/resource-slot-view.js";
import type { TileOverlayJsonFields } from "@border-empires/sim-protocol";

export type RuntimeState = {
  tiles: Array<{
    x: number;
    y: number;
    terrain?: Terrain;
    landBiome?: Tile["landBiome"];
    resource?: string;
    dockId?: string;
    ownerId?: string;
    ownershipState?: string;
    /** Persistent-border reach owner (Runtime.reachBorder) — preserved through enrichment so full-visibility snapshots keep reach borders/hatching. */
    reachOwnerId?: string;
    townJson?: string;
    townType?: "MARKET" | "FARMING";
    townName?: string;
    townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  } & TileOverlayJsonFields>;
  players: Array<import("@border-empires/shared").ResourceSupplyPlayerState & {
    id: string;
    name?: string;
    points: number;
    manpower: number;
    manpowerCapSnapshot?: number;
    /** Exported with each player; its biota towns set how much of its tier's coin a short town earns. */
    manpowerBreakdown?: import("@border-empires/sim-protocol").ManpowerBreakdown;
    techIds: string[];
    domainIds: string[];
    afcUpgradeRuleset?: "afc-v1";
    afcCoreTownKeys?: string[];
    afcScarcityFoodSlots?: number;
    chosenTrickleResource?: "TITANIUM" | "UMBRITE" | "CRYSTAL";
    lifetimeGarrisons?: number;
    achievements?: import("@border-empires/game-domain").PlayerAchievementState;
    redeploys?: number;
    autoSettle?: AutoSettlePrefs;
    wonderLastFreeRushBuyAt?: number;
    revealedEmpireId?: string;
    wonderTechGoldDiscount?: number;
    manifestsGifted?: number;
    eventLog?: PlayerEventLogEntry[];
    strategicResources: Partial<Record<StrategicResourceKey, number>>;
    allies: string[];
    truces?: string[];
    vision: number;
    visionRadiusBonus: number;
    ownedTownTileKeys?: string[];
    settledTileCount?: number;
    townCount?: number;
    incomePerMinute?: number;
    afcEnvoyIncomePerMinute?: number;
    integrityIncomePerMinute?: number;
    regimentsPaidFor?: number;
    incomeMultiplier?: number;
    strategicProductionPerMinute?: Record<StrategicResourceKey, number>;
    activeDevelopmentProcessCount?: number;
  }>;
  activeLocks?: Array<{
    commandId: string;
    playerId: string;
    actionType?: "ATTACK" | "EXPAND";
    originKey: string;
    targetKey: string;
    resolvesAt: number;
    combatResolutionJson?: string;
  }>;
  docks?: Array<{ dockId: string; tileKey: string; pairedDockId: string; connectedDockIds?: readonly string[] }>;
  playerYieldCollectionEpochByPlayer?: Array<{ playerId: string; collectedAt: number }>;
  terrainEpoch?: number;
};

export type StrategicResourceKey = "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";
export type EconomyResourceKey = StrategicResourceKey | "GOLD";
export type EconomyBucket = {
  label: string;
  amountPerMinute: number;
  count: number;
  resourceKey?: EconomyResourceKey;
  note?: string;
};
export type EconomyBreakdown = Record<EconomyResourceKey, { sources: EconomyBucket[]; sinks: EconomyBucket[] }>;
export type UpkeepPerMinute = { food: number; titanium: number; umbrite: number; crystal: number; gold: number };
export type UpkeepLastTick = {
  foodCoverage: number;
  gold: { contributors: EconomyBucket[] };
  food: { contributors: EconomyBucket[] };
  titanium: { contributors: EconomyBucket[] };
  crystal: { contributors: EconomyBucket[] };
  umbrite: { contributors: EconomyBucket[] };
};
export type LivePlayerEconomySnapshot = {
  incomePerMinute: number;
  strategicProductionPerMinute: Record<StrategicResourceKey, number>;
  resourceSlots: { supply: Record<SlotResource, number>; demand: Record<SlotResource, number>; sources?: ResourceSlotSources; bonusSupply?: import("@border-empires/shared").NetworkSupplyStatus };
  dormantStructures: DormantStructureDetail[];
  upkeepPerMinute: UpkeepPerMinute;
  upkeepLastTick: UpkeepLastTick;
  economyBreakdown: EconomyBreakdown;
  fedTownKeys: Set<string>;
  fedTownKeysByPlayer: Map<string, Set<string>>;
};

// Wraps both axes (WORLD_WIDTH/WORLD_HEIGHT, matching worldgen/vision's own
// wrapX/wrapY convention) so a support-ring/8-neighbor loop's x±1 or y±1
// around a town on the map edge resolves to the tile that actually wraps
// there instead of a nonexistent out-of-bounds key. A no-op for any
// already-in-bounds tile (every real stored tile), so this is safe for the
// existing "keyFor(tile.x, tile.y)" map-building convention too.
export const keyFor = (x: number, y: number): string => `${wrapX(x, WORLD_WIDTH)},${wrapY(y, WORLD_HEIGHT)}`;

export const snapshotEconomyPlayer = (player: RuntimeState["players"][number] | undefined): EconomyPlayer | undefined =>
  player
    ? {
        id: player.id,
        techIds: new Set(player.techIds),
        domainIds: new Set(player.domainIds),
        allies: new Set(player.allies),
        ...(player.afcUpgradeRuleset ? { afcUpgradeRuleset: player.afcUpgradeRuleset } : {}),
        ...(player.afcCoreTownKeys ? { afcCoreTownKeys: player.afcCoreTownKeys } : {}),
        ...(player.afcScarcityFoodSlots ? { afcScarcityFoodSlots: player.afcScarcityFoodSlots } : {}),
        mods: { attack: 1, defense: 1, income: player.incomeMultiplier ?? 1, vision: player.vision }
      }
    : undefined;

export const parseTown = (tile: RuntimeState["tiles"][number]): Partial<NonNullable<Tile["town"]>> | undefined => {
  if (tile.townJson) {
    try {
      return JSON.parse(tile.townJson) as Partial<NonNullable<Tile["town"]>>;
    } catch {
      return undefined;
    }
  }
  if (!tile.townType) return undefined;
  return {
    ...(tile.townName ? { name: tile.townName } : {}),
    type: tile.townType,
    populationTier: tile.townPopulationTier ?? "SETTLEMENT"
  };
};

export const parseStructure = <T>(json: string | undefined): T | undefined => {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as T;
  } catch {
    return undefined;
  }
};

// §5.4/§14.3 bugfix: economicStructure is included so every reconnect-path
// consumer of domainTilesByKey (dockSupportedByHarborExchange, and
// economy-network.ts's hasSupportedStructure for Clearing House/Garrison
// Hall/Neural Works) can actually see it — this field used to be omitted
// entirely, which silently zeroed the Harbor Exchange dock-gold bonus (and,
// less visibly, the Clearing House/Ancillary Depot/Neural Works network bonuses
// too, since they read the exact same tiles map) for every player on the
// cold/reconnect snapshot path, never on the live incremental path. Checked
// every other domainTilesByKey/settledDomainTilesByPlayerId consumer first —
// none branches on economicStructure being absent as anything other than
// "no structure here," so populating it only fixes the false-negative, it
// doesn't change any other behavior.
export const toDomainTile = (tile: RuntimeState["tiles"][number], town = parseTown(tile)): DomainTileState => ({
  x: tile.x,
  y: tile.y,
  terrain: tile.terrain ?? "LAND",
  ...(tile.landBiome ? { landBiome: tile.landBiome } : {}),
  ...(tile.resource ? { resource: tile.resource as DomainTileState["resource"] } : {}),
  ...(tile.dockId ? { dockId: tile.dockId } : {}),
  ...(tile.ownerId ? { ownerId: tile.ownerId } : {}),
  ...(tile.ownershipState ? { ownershipState: tile.ownershipState as DomainTileState["ownershipState"] } : {}),
  ...(() => {
    const economicStructure = parseStructure<DomainTileState["economicStructure"]>(tile.economicStructureJson);
    return economicStructure ? { economicStructure } : {};
  })(),
  ...(town
    ? {
        town: {
          ...(town.name ? { name: town.name } : {}),
          type: town.type ?? tile.townType ?? "FARMING",
          populationTier: town.populationTier ?? tile.townPopulationTier ?? "SETTLEMENT",
          ...(town.terrainProfile ? { terrainProfile: town.terrainProfile } : {}),
          ...(town.coastal ? { coastal: true } : {}),
          ...(typeof town.connectedTownCount === "number" ? { connectedTownCount: town.connectedTownCount } : {}),
          ...(typeof town.connectedTownBonus === "number" ? { connectedTownBonus: town.connectedTownBonus } : {}),
          ...(Array.isArray(town.connectedTownNames) ? { connectedTownNames: town.connectedTownNames } : {})
        }
      }
    : {})
});

export const EMPTY_TOWN_KEY_SET: ReadonlySet<string> = new Set<string>();
export const nearbyWarTownKeysCache: WeakMap<RuntimeState, ReadonlySet<string>> = new WeakMap();
export const domainTilesByKeyCache: WeakMap<RuntimeState, Map<string, DomainTileState>> = new WeakMap();
export const settledDomainTilesByPlayerIdCache: WeakMap<RuntimeState, Map<string, DomainTileState[]>> = new WeakMap();
export const firstThreeTownKeysByPlayerCache: WeakMap<RuntimeState, Map<string, Set<string>>> = new WeakMap();
export const strategicProductionByPlayerCache: WeakMap<RuntimeState, Map<string, Record<StrategicResourceKey, number>>> = new WeakMap();
export const fedTownKeysByPlayerCache: WeakMap<RuntimeState, Map<string, Set<string>>> = new WeakMap();
// §5.4: per-player resource-slot dormancy, computed once per snapshot and
// shared by buildFedTownKeysByPlayer (FOOD) and every reconnect-path
// support-structure/dock bonus check (economicStructure) — see
// buildResourceSlotDormancyByPlayer in snapshot-economy-helpers.ts.
export const resourceSlotDormancyByPlayerCache: WeakMap<RuntimeState, Map<string, ResourceSlotDormancy>> = new WeakMap();

// Cached helper — toDomainTile calls JSON.parse(townJson) per town tile;
// rebuilding for all 202,500 tiles on every player bootstrap is the single
// most expensive synchronous operation in buildLivePlayerEconomySnapshot.
export const getDomainTilesByKey = (runtimeState: RuntimeState): Map<string, DomainTileState> => {
  const cached = domainTilesByKeyCache.get(runtimeState);
  if (cached) return cached;
  const result = new Map<string, DomainTileState>();
  for (const tile of runtimeState.tiles) result.set(keyFor(tile.x, tile.y), toDomainTile(tile));
  domainTilesByKeyCache.set(runtimeState, result);
  return result;
};

export const buildSettledDomainTilesByPlayerId = (
  runtimeState: RuntimeState,
  domainTilesByKey: ReadonlyMap<string, DomainTileState>
): Map<string, DomainTileState[]> => {
  const cached = settledDomainTilesByPlayerIdCache.get(runtimeState);
  if (cached) return cached;
  const byPlayerId = new Map<string, DomainTileState[]>();
  for (const tile of runtimeState.tiles) {
    if (!tile.ownerId || tile.ownershipState !== "SETTLED") continue;
    const domainTile = domainTilesByKey.get(keyFor(tile.x, tile.y));
    if (!domainTile) continue;
    const current = byPlayerId.get(tile.ownerId) ?? [];
    current.push(domainTile);
    byPlayerId.set(tile.ownerId, current);
  }
  settledDomainTilesByPlayerIdCache.set(runtimeState, byPlayerId);
  return byPlayerId;
};

// Deliberately NOT a thin wrapper around firstThreeTownKeysForPlayer
// (economy-network.ts) — this does one single pass over every world tile,
// bucketing every player's first three at once, instead of a per-player
// ordered scan. Both must agree on eligibility (SETTLEMENT tier excluded —
// see firstThreeTownKeysForPlayer's own doc comment for why) even though
// their iteration order can differ; keep that exclusion in sync between the
// two if either changes.
export const buildFirstThreeTownKeysByPlayer = (
  runtimeState: RuntimeState
): Map<string, Set<string>> => {
  const cached = firstThreeTownKeysByPlayerCache.get(runtimeState);
  if (cached) return cached;
  const result = new Map<string, Set<string>>();
  for (const player of runtimeState.players) result.set(player.id, new Set(player.afcUpgradeRuleset ? player.afcCoreTownKeys ?? [] : []));
  const newRulesPlayers = new Set(runtimeState.players.filter(player => player.afcUpgradeRuleset).map(player => player.id));
  for (const tile of runtimeState.tiles) {
    if (!tile.ownerId || tile.ownershipState !== "SETTLED" || !(tile.townJson || tile.townType)) continue;
    if (tile.townPopulationTier === "SETTLEMENT") continue;
    if (newRulesPlayers.has(tile.ownerId)) continue;
    const firstThree = result.get(tile.ownerId);
    if (!firstThree || firstThree.size >= 3) continue;
    firstThree.add(keyFor(tile.x, tile.y));
  }
  firstThreeTownKeysByPlayerCache.set(runtimeState, result);
  return result;
};

const computeTownKeysWithNearbyWar = (runtimeState: RuntimeState): ReadonlySet<string> => {
  const nowMs = Date.now();
  const result = new Set<string>();
  for (const tile of runtimeState.tiles) {
    if (tile.ownershipState !== "SETTLED" || (!tile.townJson && !tile.townType)) continue;
    const town = parseTown(tile);
    if (typeof town?.nearbyWarPausedUntil === "number" && town.nearbyWarPausedUntil > nowMs) {
      result.add(keyFor(tile.x, tile.y));
    }
  }
  return result.size > 0 ? result : EMPTY_TOWN_KEY_SET;
};

export const townKeysWithNearbyWar = (runtimeState: RuntimeState): ReadonlySet<string> => {
  const cached = nearbyWarTownKeysCache.get(runtimeState);
  if (cached) return cached;
  const fresh = computeTownKeysWithNearbyWar(runtimeState);
  nearbyWarTownKeysCache.set(runtimeState, fresh);
  return fresh;
};
