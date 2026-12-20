import type { MusterState } from "./muster-state.js"; import type { WaystationTileState } from "./waystation-types.js";
import type { TileAfcState, TileEconomicStructureState, TileFortState, TileObservatoryState, TileSiegeBatteryState } from "./tile-structure-state-types.js";
export type { TileAfcState, TileEconomicStructureState, TileFortState, TileObservatoryState, TileSiegeBatteryState };

export type Terrain = "LAND" | "SEA" | "COASTAL_SEA" | "MOUNTAIN";
export const isSeaTerrain = (terrain: Terrain): terrain is "SEA" | "COASTAL_SEA" => terrain === "SEA" || terrain === "COASTAL_SEA";
export type ResourceType = import("./resource-networks/resource-networks.js").NetworkResource | "FARM" | "TITANIUM" | "GEMS" | "FISH" | "UMBRITE";
export type TileKey = `${number},${number}`;
export type PlayerId = string;
export type LandBiome = "GRASS" | "SAND" | "COASTAL_SAND" | "TUNDRA" | "PLAINS" | "JUNGLE" | "MARSH" | "SNOW" | "GRASSLAND"; // PLAINS/JUNGLE/MARSH/SNOW (v8+) and GRASSLAND (v9+) are visual-only promotions -- see visualLandBiomeAt in worldgen-visual-biome.ts
export type ClusterType = "FERTILE_PLAINS" | "TITANIUM_HILLS" | "CRYSTAL_BASIN" | "HORSE_STEPPES" | "ANCIENT_RUINS" | "COASTAL_SHOALS";
export type RegionType = "FERTILE_PLAINS" | "BROKEN_HIGHLANDS" | "DEEP_FOREST" | "ANCIENT_HEARTLAND" | "CRYSTAL_WASTES";
// Neither kind is written any more (encirclement is instant; out-of-reach decay was removed). Kept so older snapshots/wire payloads still type-check; the simulation strips OUT_OF_REACH stamps at boot.
export type FrontierDecayKind = "ENCIRCLEMENT" | "OUT_OF_REACH";
export type FortStatus = "under_construction" | "active" | "removing";
export type SiegeBatteryStatus = "under_construction" | "active" | "removing";
export type FortVariant = "FORT" | "TITANIUM_BASTION" | "THUNDER_BASTION" | "PALISADE";
export type SiegeBatteryVariant = "SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER";
export type ObservatoryStatus = "under_construction" | "active" | "inactive" | "removing";
// Automated Fabrication Complex / AFC (Phase 6, docs/manifest-tree-mapping-plan.md):
// placed instantly at spawn, not built through the normal queue -- "inactive"
// is reserved for a future capture/disable mechanic, not used by this first
// slice.
export type AfcStatus = "active" | "inactive";
export type SeasonStatus = "active" | "archived";
export type OwnershipState = "FRONTIER" | "SETTLED" | "BARBARIAN";
export type VisibilityState = "VISIBLE" | "FOG" | "UNEXPLORED";
export type TownType = "MARKET" | "FARMING";
export type { EmpireVisualTint, EmpireBorderStyle, EmpireStructureAccent } from "./empire-cosmetics-types.js";
import type { TownWireSummary } from "./town-wire-summary.js";
import type { DiplomacyTerms } from "./diplomacy-terms/diplomacy-terms.js";
export type { TownWireSummary } from "./town-wire-summary.js";
export type { NaturalWonderType, NaturalWonderState } from "./natural-wonder-types.js";
import type { ConverterMode, EconomicStructure } from "./economic-structure.js";
export type { ConverterMode, EconomicStructure };

export type EconomicStructureType =
  | import("./resource-networks/resource-networks.js").NetworkBuilding
  | "HYDROGARDEN"
  | "HYDROWORKS"
  | "FARM_PLOT"
  | "HYDROGARDEN_PLOT"
  | "TITANIUM_REFINERY"
  | "UMBRITE_REFINERY"
  | "CRYSTAL_REFINERY"
  | "TITANIUM_SMELTER"
  | "UMBRITE_DISTILLERY"
  | "CRYSTAL_CUTTER"
  | "MANUFACTORY"
  | "INCUBATION_ENGINE"
  | "CENSUS_HALL"
  | "CLEARING_HOUSE"
  | "SKY_DOCK"
  | "AMBARIC_TRANSFORMER"
  | "PALISADE"
  | "RELAY_BEACON"
  | "UMBRITE_WORKS"
  | "HIGH_YIELD_UMBRITE_WORKS"
  | "TITANIUM_WORKS"
  | "HIGH_YIELD_TITANIUM_WORKS"
  | "AETHER_CONDENSER"
  | "HIGH_YIELD_AETHER_CONDENSER"
  | "TRADE_NEXUS"
  | "ANCILLARY_DEPOT"
  | "VIVARIUM"
  | "HARBOR_EXCHANGE"
  | "NEURAL_WORKS"
  | "MINISTRY_HALL"
  | "RESONANCE_GRID"
  | "ANCILLARY_FACTORY"
  | "RESERVE_LATTICE"
  | "IMPERIAL_EXCHANGE_PART_1"
  | "IMPERIAL_EXCHANGE_PART_2"
  | "IMPERIAL_EXCHANGE_PART_3"
  | "SOVEREIGN_SIEGE_ENGINE_PART_1"
  | "SOVEREIGN_SIEGE_ENGINE_PART_2"
  | "SOVEREIGN_SIEGE_ENGINE_PART_3"
  | "AEGIS_DOME_PART_1"
  | "AEGIS_DOME_PART_2"
  | "AEGIS_DOME_PART_3"
  | "ASTRAL_DOCK_PART_1"
  | "ASTRAL_DOCK_PART_2"
  | "ASTRAL_DOCK_PART_3"
  | "CENSUS_DIRECTORATE_PART_1"
  | "CENSUS_DIRECTORATE_PART_2"
  | "CENSUS_DIRECTORATE_PART_3"
  | "TITANIUM_LEVY_PART_1"
  | "TITANIUM_LEVY_PART_2"
  | "TITANIUM_LEVY_PART_3"
  | "IMPERIAL_EXCHANGE"
  | "SOVEREIGN_SIEGE_ENGINE"
  | "AEGIS_DOME"
  | "ASTRAL_DOCK"
  | "CENSUS_DIRECTORATE"
  | "TITANIUM_LEVY"
  | "WEAPONS_WORKSHOP"
  | "TITANIUM_WEAPONS_FACTORY"
  | "UMBRITE_WEAPONS_FACTORY";
// The late-game monument family: each is built in stages (a "*_PART"
// intermediate, then the finished structure below). Single source of truth
// for anything that needs to identify "is this a monument" (e.g. season
// winner stats).
export const MONUMENTAL_STRUCTURE_TYPES = ["IMPERIAL_EXCHANGE", "SOVEREIGN_SIEGE_ENGINE", "AEGIS_DOME", "ASTRAL_DOCK", "CENSUS_DIRECTORATE", "TITANIUM_LEVY"] as const;
export type MonumentalStructureType = (typeof MONUMENTAL_STRUCTURE_TYPES)[number];
export type PopulationTier = "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
export type TownGrowthUpgradeTier = "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
export type SeasonVictoryPathId =
  | "TOWN_CONTROL"
  | "ECONOMIC_HEGEMONY"
  | "RESOURCE_MONOPOLY"
  | "MARITIME_SUPREMACY"
  | "DIPLOMATIC_DOMINANCE";

export interface EmpireVisualStyle {
  primaryOverlay: string;
  secondaryTint: import("./empire-cosmetics-types.js").EmpireVisualTint;
  borderStyle: import("./empire-cosmetics-types.js").EmpireBorderStyle;
  structureAccent: import("./empire-cosmetics-types.js").EmpireStructureAccent;
}

export interface TileHistory {
  lastOwnerId?: PlayerId | null;
  previousOwners: PlayerId[];
  captureCount: number;
  lastCapturedAt?: number | null;
  lastStructureType?: "FORT" | "SIEGE_BATTERY" | "OBSERVATORY" | EconomicStructureType | null;
  structureHistory: Array<"FORT" | "SIEGE_BATTERY" | "OBSERVATORY" | EconomicStructureType>;
  wasMountainCreatedByPlayer?: boolean;
  wasMountainRemovedByPlayer?: boolean;
}

export interface TileUpkeepEntry {
  label: string;
  perMinute: Partial<Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE" | "GOLD", number>>;
}

export interface SeasonVictoryObjectiveView {
  id: SeasonVictoryPathId;
  name: string;
  description: string;
  leaderPlayerId?: PlayerId;
  leaderName: string;
  progressLabel: string;
  selfProgressLabel?: string;
  thresholdLabel: string;
  holdDurationSeconds: number;
  holdRemainingSeconds?: number;
  statusLabel: string;
  conditionMet: boolean;
  /** Leader's and the viewer's own 0..1 progress to the win line (Ranks race tracks). */
  progress?: number;
  selfProgress?: number;
  /** Up to two runners-up behind the leader, best first (progress means the same as selfProgress). */
  contenders?: Array<{ playerId: PlayerId; name: string; progress: number }>;
}

export interface SeasonWinnerView {
  playerId: PlayerId;
  playerName: string;
  crownedAt: number;
  objectiveId: SeasonVictoryPathId;
  objectiveName: string;
  // Deadliest-tile / longest-road misc stats, captured once at crowning and
  // persisted with the winner (see sim-protocol's SeasonWinnerSnapshot) so a
  // reconnecting/late-joining client still gets them via INIT.
  seasonStats?: { mostDeadlyTile?: { x: number; y: number; manpowerLost: number }; longestRoad?: { tileCount: number } };
  // Bounded per-player score-over-time samples for the season-end score graph (same persist-alongside-winner pattern as seasonStats).
  scoreHistory?: Array<{ playerId: PlayerId; playerName: string; points: Array<{ t: number; score: number }> }>;
}

export interface TruceRequest {
  id: string;
  fromPlayerId: PlayerId;
  toPlayerId: PlayerId;
  createdAt: number;
  expiresAt: number;
  durationHours: 12 | 24;
  fromName?: string;
  toName?: string;
  terms?: DiplomacyTerms;
  /** Sent while a truce was already running: accepting adds durationHours to its end. */
  extendsTruce?: true;
}

export interface ActiveTruceView {
  otherPlayerId: PlayerId;
  otherPlayerName: string;
  startedAt: number;
  endsAt: number;
  createdByPlayerId: PlayerId;
}

export interface ActiveAetherBridgeView {
  bridgeId: string;
  ownerId: PlayerId;
  from: { x: number; y: number };
  to: { x: number; y: number };
  startedAt: number;
  endsAt: number;
}

export interface ActiveAetherWallView {
  wallId: string;
  ownerId: PlayerId;
  origin: { x: number; y: number };
  direction: "N" | "E" | "S" | "W";
  length: 1 | 2 | 3;
  startedAt: number;
  endsAt: number;
}

export type StrategicReplayEventType =
  | "OWNERSHIP"
  | "STRUCTURE"
  | "TRUCE_START"
  | "TRUCE_BREAK"
  | "AETHER_BRIDGE"
  | "HOLD_START"
  | "HOLD_BREAK"
  | "WINNER";

export interface StrategicReplayEvent {
  id: string;
  at: number;
  type: StrategicReplayEventType;
  label: string;
  playerId?: PlayerId;
  playerName?: string;
  targetPlayerId?: PlayerId;
  targetPlayerName?: string;
  ownerId?: PlayerId | null;
  ownershipState?: OwnershipState | null;
  x?: number;
  y?: number;
  from?: { x: number; y: number };
  to?: { x: number; y: number };
  structureType?: "FORT" | "SIEGE_BATTERY" | "OBSERVATORY" | EconomicStructureType;
  objectiveId?: SeasonVictoryPathId;
  objectiveName?: string;
  isBookmark?: boolean;
}

export interface Tile {
  x: number;
  y: number;
  terrain: Terrain;
  detailLevel?: "summary" | "full";
  fogged?: boolean;
  resource?: ResourceType;
  ownerId?: PlayerId;
  ownershipState?: OwnershipState;
  capital?: boolean | undefined;
  breachShockUntil?: number;
  // Post-capture hold window end (capture-hold.ts) -- FRONTIER only.
  captureHoldUntil?: number;
  warScarLevel?: number;
  warScarUntil?: number;
  razedWreckUntil?: number;
  razedWreck?: string;
  // Planetary Defense camp (its camp tile key) a barbarian tile belongs to.
  campId?: string;
  frontierDecayAt?: number;
  frontierDecayKind?: FrontierDecayKind;
  continentId?: number;
  clusterId?: string;
  clusterType?: ClusterType;
  landBiome?: LandBiome;
  regionType?: RegionType;
  dockId?: string;
  dock?: {
    baseGoldPerMinute: number;
    goldPerMinute: number;
    connectedDockCount: number;
    modifiers?: Array<{ label: string; percent: number; deltaGoldPerMinute: number }>;
  };
  naturalWonder?: import("./natural-wonder-types.js").NaturalWonderState | null;
  // Watchtower site: world-generated scouting structure. Dormant until a player expands onto its tile, then a one-time 10s vision pulse (revealUntil). Waystation site: denser frontier outpost (~1 per 400 tiles) granting ONE randomly-chosen effect on activation (VISION is a timed look, WAYSTATION_VISION_REVEAL_TTL_MS) -- see runtime-waystation-activation.ts and WaystationTileState (waystation-types.ts) for the grantedEffect/detail fields the client's activation popup reads.
  watchtower?: { activated: boolean; activatedByPlayerId?: string; revealUntil?: number } | null; waystation?: WaystationTileState | null;
  town?: TownWireSummary;
  yieldRate?: {
    goldPerMinute?: number;
  };
  fort?: TileFortState;
  siegeBattery?: TileSiegeBatteryState;
  observatory?: TileObservatoryState;
  afc?: TileAfcState;
  economicStructure?: TileEconomicStructureState;
  upkeepEntries?: TileUpkeepEntry[];
  sabotage?: { ownerId: PlayerId; endsAt: number; outputMultiplier: number; observatoryTileKey?: string };
  history?: TileHistory;
  lastChangedAt: number;
  muster?: MusterState;
}

export interface StatsMods {
  attack: number;
  defense: number;
  income: number;
  vision: number;
}

import type { MissionState, MissionStats, PendingResearch } from "./mission-types.js";
export type { MissionKind, MissionState, MissionStats, PendingResearch } from "./mission-types.js";

export interface PlayerActivityEntry {
  id: string;
  title: string;
  detail: string;
  type: "combat" | "mission" | "error" | "info" | "alliance" | "tech";
  severity: "info" | "success" | "warn" | "error";
  at: number;
  tileKey?: TileKey;
  actionLabel?: string;
}

export type PlayerRespawnReasonCode = "eliminated" | "auth_recovery" | "startup_recovery";

export interface PlayerRespawnNotice {
  id: string;
  at: number;
  reasonCode: PlayerRespawnReasonCode;
  title: string;
  summary: string;
  detail: string;
  triggerEvent: string;
  playerId: PlayerId;
  playerName: string;
  previousTerritoryTiles: number;
  previousTerritoryStrength: number;
  previousExposure: number;
  wasEliminated: boolean;
  respawnPending: boolean;
  wasOnline?: boolean;
  previousHomeTileKey?: TileKey;
  spawnTileKey?: TileKey;
  /** Elimination only: who took the most of the fallen empire's land in the last 24h. */
  fellToPlayerId?: PlayerId;
  /** Elimination by the player's own AFC withdrawal, not by conquest. */
  withdrawn?: boolean;
  /** `at` is when this notice was made, not when the empire fell (rebuilt after a restart), so no "fell 3h ago". */
  fellAtUnknown?: boolean;
}

export interface Player {
  id: PlayerId;
  name: string;
  isAi?: boolean;
  aiVictoryPath?: SeasonVictoryPathId;
  profileComplete?: boolean;
  points: number;
  level: number;
  techRootId?: string;
  techIds: Set<string>;
  domainIds: Set<string>;
  mods: StatsMods;
  powerups: Record<string, number>;
  currentResearch?: PendingResearch;
  tileColor?: string;
  missions: MissionState[];
  missionStats: MissionStats;
  territoryTiles: Set<TileKey>;
  T: number;
  E: number;
  Ts: number;
  Es: number;
  stamina: number;
  staminaUpdatedAt: number;
  manpower: number;
  manpowerUpdatedAt: number;
  manpowerCapSnapshot?: number;
  allies: Set<PlayerId>;
  spawnOrigin?: TileKey;
  capitalTileKey?: TileKey | undefined;
  spawnShieldUntil: number;
  isEliminated: boolean;
  respawnPending: boolean;
  lastActiveAt: number;
  lastEconomyWakeAt?: number;
  activityInbox: PlayerActivityEntry[];
  lastRespawnNotice?: PlayerRespawnNotice;
}

export interface CombatLock {
  originKey: TileKey;
  targetKey: TileKey;
  attackerId: PlayerId;
  defenderId?: PlayerId;
  resolvesAt: number;
}

export interface Season {
  seasonId: string;
  startAt: number;
  endAt: number;
  worldSeed: number;
  techTreeConfigId: string;
  status: SeasonStatus;
}

export interface ClusterBonusDefinition {
  attackMult?: number;
  defenseMult?: number;
  incomeMult?: number;
  visionMult?: number;
}

export interface Cluster {
  clusterId: string;
  clusterType: ClusterType;
  controlThreshold: number;
  bonusDefinition: ClusterBonusDefinition;
}

export interface Dock {
  dockId: string;
  tileKey: TileKey;
  pairedDockId: string;
  connectedDockIds?: string[];
  baseGoldPerMinute?: number;
  effectiveGoldPerMinute?: number;
  cap?: number;
  cooldownUntil: number;
  routeCooldownUntilByDockId?: Partial<Record<string, number>>;
}

export interface BarbarianAgent {
  id: string;
  x: number;
  y: number;
  progress: number;
  lastActionAt: number;
  nextActionAt: number;
}

export interface Fort {
  fortId: string;
  ownerId: PlayerId;
  tileKey: TileKey;
  variant: FortVariant;
  status: FortStatus;
  startedAt: number;
  completesAt?: number;
  disabledUntil?: number;
  previousStatus?: "active";
}

export interface SiegeBattery {
  siegeBatteryId: string;
  ownerId: PlayerId;
  tileKey: TileKey;
  variant: SiegeBatteryVariant;
  status: SiegeBatteryStatus;
  startedAt: number;
  completesAt?: number;
  previousStatus?: "active";
}

export interface Observatory {
  observatoryId: string;
  ownerId: PlayerId;
  tileKey: TileKey;
  status: ObservatoryStatus;
  completesAt?: number;
  cooldownUntil?: number;
  previousStatus?: "active" | "inactive";
}

export interface ActiveRevealEmpire {
  casterPlayerId: string;
  targetPlayerId: string;
  isActive: boolean;
}

export interface RevealEmpireStatsView {
  playerId: PlayerId;
  playerName: string;
  revealedAt: number;
  tiles: number;
  settledTiles: number;
  frontierTiles: number;
  controlledTowns: number;
  incomePerMinute: number;
  techCount: number;
  gold: number;
  manpower: number;
  manpowerCap: number;
  strategicResources: Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>;
}

export interface ActiveSabotage {
  targetTileKey: string;
  casterPlayerId: string;
  endsAt: number;
  outputMultiplier: number;
}
