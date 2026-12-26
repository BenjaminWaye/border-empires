import type { BattleWarGear, CommandEnvelope, LockedFrontierCombatResult, SimulationEvent, TileOverlayJsonFields } from "@border-empires/sim-protocol";
import type { FrontierDecayKind, Terrain, VisibilityState } from "@border-empires/shared";
import type { DomainPlayer, DomainStrategicResourceKey, FrontierCommandType } from "@border-empires/game-domain";
import type { DockRouteDefinition } from "./dock-network/dock-network.js";
import type { RecoveredCommandHistory } from "./command-recovery/command-recovery.js";
import type { RegimentBattleResult } from "./regiments/regiment-battle-attack.js";
import type { RecoveredSimulationState } from "./event-recovery/event-recovery.js";
import type { SimulationSeedProfile } from "./seed-state/seed-state.js";
import type { QueueLane } from "./command-lane/command-lane.js";
import type { VisibilityAuditSample } from "./tile-delta-visibility-filter.js";
import type { buildConnectedTownNetworkForPlayer } from "./economy-network/economy-network.js";
import type { MainThreadTaskTracker } from "./main-thread-task-tracker/main-thread-task-tracker.js";
import type { OwnershipChangeSample } from "./runtime/runtime-ownership-change-sample.js";
import type { AiHouseBandPath } from "./spawn-placement/ai-house-band.js";

export type RuntimeTileYieldEconomyContext = {
  player: DomainPlayer;
  townNetwork: ReturnType<typeof buildConnectedTownNetworkForPlayer>;
  fedTownKeys: Set<string>;
  firstThreeTownKeys: Set<string>;
  // §5.4: dormant economicStructure tile keys ("x,y") for this player — a
  // dormant Manufactory/Bank/Trade Nexus/Clearing House stops granting its gold
  // bonus. Threaded into refreshTownEconomyFields via enrichTileWithTownContext.
  dormantEconomicStructureKeys: ReadonlySet<string>;
  // Each own town's FOOD slot demand after waivers (townFoodSlotDemandByTileKey), stamped as town.foodSlotDemand.
  townFoodSlotDemandByKey?: ReadonlyMap<string, number>;
  // Each large town's sedative biota allocation; a short town earns part of its tier's coin.
  biotaTownSupply?: ReadonlyMap<string, import("@border-empires/shared").BiotaTownSupply>;
};

export type UpkeepNeed = { gold: number } & Record<"FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE", number>;

/**
 * Distinguishes player-issued frontier locks from passive defensive fire
 * (fort auto-attack). The AI strategic planner
 * only blocks on `"player"` locks; counting `"automation"` locks would
 * starve the planner because territory-automation re-locks every ~3 s as
 * long as any valid target stays in range.
 */
export type LockSource = "player" | "automation";

/**
 * Command-id prefix used by every command emitted from territory-automation
 * (fort auto-attack). Live runtime code reads
 * `LockRecord.source` directly; this constant is the back-compat fallback
 * for hydrating snapshots written before `source` existed.
 */
export const TERRITORY_AUTO_COMMAND_PREFIX = "territory-auto:";

/**
 * Session-id prefix every territory-automation `handleFrontierCommand`
 * call uses. Lock creation reads the session id to set `LockRecord.source`,
 * so this is the producer-side contract for "is this lock automation?"
 */
export const TERRITORY_AUTO_SESSION_PREFIX = "system-runtime:territory-automation:";

export const lockSourceFromSessionId = (sessionId: string): LockSource =>
  sessionId.startsWith(TERRITORY_AUTO_SESSION_PREFIX) ? "automation" : "player";

export const lockSourceFromCommandId = (commandId: string): LockSource =>
  commandId.startsWith(TERRITORY_AUTO_COMMAND_PREFIX) ? "automation" : "player";

export type LockRecord = {
  commandId: string;
  playerId: string;
  actionType: FrontierCommandType;
  manpowerCost: number;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  targetKey: string;
  originKey: string;
  resolvesAt: number;
  source: LockSource;
  combatResolution?: LockedCombatResolution;
  /** Key of the muster tile that funded this attack (may differ from originKey for remote musters). */
  musterSourceKey?: string;
  /**
   * Set on a Planetary Defense action: the camp it came from (the origin's
   * campId at launch). A win puts the target in this camp even if the origin
   * was lost mid-fight. Not persisted in snapshots: a recovered lock falls
   * back to the origin's current campId.
   */
  campId?: string;
};

export type LockedCombatResolution = {
  momentumSource?: { key: string; setAt: number };
  breakthroughTargets?: Array<{ key: string; ownerId: string }>;
  result: LockedFrontierCombatResult;
  defenderGoldLoss: number;
  targetRecentlyPillaged: boolean;
  // Shield flags (docs/muster-fronts-proposal.md §4): the defender's flag
  // that matched this attack's commitment, if any, and how much it matched --
  // computed at lock-creation time (buildLockedCombatResolution) alongside the
  // rest of the combat roll, but only actually spent at resolution time
  // (resolveLock, mirroring consumeOriginMuster's own resolve-time timing for
  // the attacker's side) since the shield tile's live amount may have moved
  // between the two.
  shield?: { tileKey: string; x: number; y: number; matched: number };
  // A battle between regiments (regiments/regiment-battle-attack.ts), fought at roll time; its losses (the
  // attacker's from its flag, the defender's from its regiments) are applied at resolution.
  regimentBattle?: RegimentBattleResult;
  /** A regiment sent at open garrisoned land (no battle) loses only the tile's own cost (owner 2026-12-26). */
  regimentOpenLandLoss?: number;
  // A FRONTIER target still inside its capture-hold window when the attack
  // was rolled (shared capture-hold.ts): a real fight, so resolution emits a
  // battle broadcast even if the hold has expired by the time it resolves.
  defendedFrontier?: boolean;
  // Each side's cosmetic battle kit at roll time (battleWarGearFor), passed
  // through to the combat broadcast for the client's battle squads.
  attackerGear?: BattleWarGear;
  defenderGear?: BattleWarGear;
};

export type AetherWallDirection = "N" | "E" | "S" | "W";

export type ActiveAetherBridgeView = {
  bridgeId: string;
  ownerId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  startedAt: number;
  endsAt: number;
};

export type ActiveAetherWallView = {
  wallId: string;
  ownerId: string;
  origin: { x: number; y: number };
  direction: AetherWallDirection;
  length: 1 | 2 | 3;
  startedAt: number;
  endsAt: number;
};

export type SimulationJob = {
  lane: QueueLane;
  run: () => void;
  enqueuedAt: number;
  commandType?: CommandEnvelope["type"];
  commandId?: string;
  scheduling?: "immediate" | "background";
};

export type StrategicResourceKey = DomainStrategicResourceKey;

export type RuntimePlayer = DomainPlayer & {
  manpowerUpdatedAt?: number;
  manpowerCapSnapshot?: number;
};

/** Retained-log gauge sample; see InMemorySimulationPersistence.stats(). */
export type PersistenceLogStats = { commandsHeld: number; eventsHeld: number; evictedTotal: number };

export type SimulationPersistence = {
  recordCommand: (command: CommandEnvelope) => void;
  recordEvent: (event: SimulationEvent) => void;
  snapshot: () => {
    commands: CommandEnvelope[];
    events: SimulationEvent[];
  };
  /** Optional: implementations that retain a growable log expose its size for gauges. */
  stats?: () => PersistenceLogStats;
};

// Keeps only the most recent entries. SimulationRuntime defaults to this class
// and nothing in production reads snapshot() (only tests do), so an unbounded
// log leaked every command/event ever emitted -- on 2026-10-04 heap snapshots
// showed ~166 MB of the growth was retained PLAYER_UPDATE payloadJson strings,
// OOM-killing the sim worker roughly every 18h on staging and prod.
export const DEFAULT_MAX_IN_MEMORY_PERSISTENCE_ENTRIES = 2_000;

export class InMemorySimulationPersistence implements SimulationPersistence {
  private readonly commands: CommandEnvelope[] = [];
  private readonly events: SimulationEvent[] = [];
  private evictedCount = 0;

  constructor(private readonly maxEntries: number = DEFAULT_MAX_IN_MEMORY_PERSISTENCE_ENTRIES) {}

  // Trim in batches (at 125% of the cap) so a push is not an O(cap) shift.
  private trim<T>(list: T[]): void {
    if (list.length < this.maxEntries + Math.ceil(this.maxEntries / 4)) return;
    this.evictedCount += list.length - this.maxEntries;
    list.splice(0, list.length - this.maxEntries);
  }

  // Held sizes sit between maxEntries and 125% of it (batched trim); evictedTotal is monotonic.
  stats(): PersistenceLogStats {
    return { commandsHeld: this.commands.length, eventsHeld: this.events.length, evictedTotal: this.evictedCount };
  }

  recordCommand(command: CommandEnvelope): void {
    this.commands.push(command);
    this.trim(this.commands);
  }

  recordEvent(event: SimulationEvent): void {
    this.events.push(event);
    this.trim(this.events);
  }

  snapshot(): { commands: CommandEnvelope[]; events: SimulationEvent[] } {
    return {
      commands: [...this.commands],
      events: [...this.events]
    };
  }
}

export type SimulationRuntimeOptions = {
  now?: () => number;
  persistence?: SimulationPersistence;
  backgroundBatchSize?: number;
  scheduleSoon?: (task: () => void) => void;
  scheduleAfter?: (delayMs: number, task: () => void) => void;
  /** Per-player PLAYER_UPDATE coalescing window (see runtime-player-update-emitter.ts); 0 = every emit synchronous (default). */
  playerUpdateCoalesceMs?: number;
  initialState?: RecoveredSimulationState;
  initialCommandHistory?: RecoveredCommandHistory;
  seedProfile?: SimulationSeedProfile;
  seedTiles?: Map<string, import("@border-empires/game-domain").DomainTileState>;
  seedDocks?: DockRouteDefinition[];
  // Authoritative, frozen worldgen terrain reader (e.g. sourced from
  // worldgen_baselines) used to backfill/self-heal dock sea routes on boot.
  // See createDocksFromInitialState.
  dockRouteBackfillReader?: import("./dock-network/dock-sea-routes.js").SeaRouteTerrainReader;
  initialPlayers?: Map<string, RuntimePlayer>;
  mergeSeedTilesWithInitialState?: boolean;
  // Galactic meta-layer v0 (§5, §12): granted once, the first time this
  // playerId spawns territory in the new season — see
  // ensurePlayerHasSpawnTerritory.
  pendingGalacticWonderBonus?: { playerId: string };
  // Start time of the season this runtime belongs to, or undefined while it
  // isn't active (pending/ended) -- drives the late-join landing reserve
  // (landingManpowerReserve in @border-empires/shared). A getter because a
  // pending season's start moves when it activates. Omitted: no late-join bonus.
  seasonStartedAt?: () => number | undefined;
  commandTrace?: (sample: Record<string, unknown>) => void;
  onOwnershipChange?: (sample: OwnershipChangeSample) => void;
  // True while playerId has a live, connected client (a real SubscribePlayer
  // subscription, not just a durable record existing) -- used to gate the
  // waypoint-queue auto-drain (runtime-waypoint-queue-command-handlers.ts) so
  // it only runs as offline/disconnected continuation. An online client
  // already drives its own waypoint queue; the sim's in-process drain would
  // otherwise win every race against it (no network round trip), bouncing
  // the client's own attempt off a rejection on every hop. Omitted in
  // contexts that don't track live sessions (e.g. most tests) -- the drain
  // then falls back to always running, matching the pre-existing behavior.
  isPlayerSubscribed?: (playerId: string) => boolean;
  onQueueDrain?: (sample: {
    durationMs: number;
    processedJobs: number;
    backgroundJobsProcessed: number;
    yieldedForBackground: boolean;
    processedByLane: Record<QueueLane, number>;
    queueDepthsBefore: Record<QueueLane, number>;
    queueDepthsAfter: Record<QueueLane, number>;
  }) => void;
  onJobApplied?: (sample: {
    lane: QueueLane;
    durationMs: number;
    commandType?: CommandEnvelope["type"];
    commandId?: string;
  }) => void;
  wrapJobRun?: (
    run: () => void,
    meta: { lane: QueueLane; commandType?: CommandEnvelope["type"]; commandId?: string }
  ) => () => void;
  maxTerminalCommandReplayHistory?: number;
  maxPlayerSeqReplayEntries?: number;
  onVisibilityAudit?: (sample: VisibilityAuditSample) => void;
  // Wraps the exact synchronous blocks worth attributing on an event_loop_blocked
  // stall (currently: classifyVisibilityForPlayer). Optional so tests/other
  // callers can omit it; falls back to a plain call.
  trackSyncMainThreadTask?: MainThreadTaskTracker["trackSync"];
  onCaptureRevealBuilt?: (sample: {
    commandId: string;
    playerId: string;
    tileCount: number;
    durationMs: number;
  }) => void;
  /**
   * Phase 4: when this returns true the drain loop skips ai-lane background
   * jobs and yields immediately so that concurrent login exports run uncontested.
   * System-lane jobs still run (they are needed to settle commands mid-export).
   * Called at the head of each drain cycle before touching the background queue.
   */
  shouldPauseBackground?: () => boolean;
  onMusterRemoteAttack?: () => void;
  onMusterRemoteBlocked?: () => void;
  onMusterRemoteBlockedBarbarian?: () => void;
  onAutoFillTiles?: (count: number) => void;
  /** Fires each time an inactive human's converter gold upkeep is netted
   *  against income (runtime-upkeep-accrual.ts). Zero forever while offline
   *  converter owners exist means the offset never engages. */
  onUpkeepNettedWhileIncomePaused?: (playerId: string) => void;
  /** Fires whenever ensurePlayerHasSpawnTerritory places a fresh auth_recovery
   *  spawn for a human player — this overwrites their prior empire location,
   *  so a nonzero rate is worth alerting on. */
  onAuthRecoveryRespawn?: () => void;
  /** Fires when the auth_recovery respawn path is suppressed by the
   *  world-sanity guard (territory read as zero but the world tile map
   *  itself was empty, i.e. territory data was not confirmed loaded). */
  onAuthRecoveryRespawnGuarded?: () => void;
  /** Fires with the AI House band rule that placed a human landing
   *  (sim_spawn_ai_band_*_total): knock-out re-landings (respawnIfEliminated,
   *  respawnPlayerOnUnownedLand) and any landing that passes no
   *  onAiHouseBandPick of its own (the join path passes one). */
  onSpawnAiBandPick?: (path: AiHouseBandPath) => void;
};

/** The respawn metric callbacks, copied out of the options so the runtime does not retain initialState. */
export type RespawnMetricHookKey = "onAuthRecoveryRespawn" | "onAuthRecoveryRespawnGuarded" | "onSpawnAiBandPick";
export type RuntimeRespawnMetricHooks = { [K in RespawnMetricHookKey]: SimulationRuntimeOptions[K] | undefined };

export type SimulationTileWireDelta = {
  x: number;
  y: number;
  terrain?: Terrain;
  /** Present-but-undefined is an explicit clear (last salvage load, unrevealed for this viewer). */
  resource?: string | undefined;
  prospectSignature?: "BLACKWOOD_CANOPY" | "FERROUS_DUST" | "REFRACTIVE_GROUND";
  dockId?: string;
  ownerId?: string | undefined;
  ownershipState?: string | undefined;
  /** Persistent-border reach owner at this tile (Runtime.reachBorder), independent of ownerId/ownershipState — see reachBorderOwnerAt. */
  reachOwnerId?: string | undefined;
  frontierDecayAt?: number | undefined;
  frontierDecayKind?: FrontierDecayKind | undefined;
  breachShockUntil?: number | undefined;
  captureHoldUntil?: number | undefined;
  warScarLevel?: number | undefined;
  warScarUntil?: number | undefined;
  razedWreckUntil?: number | undefined;
  razedWreck?: string | undefined;
  campId?: string | undefined;
  townJson?: string;
  townType?: "MARKET" | "FARMING";
  townName?: string;
  townPopulationTier?: "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS";
  yieldRate?: { goldPerMinute?: number };
  /** Fog-of-war authority tag — see VisibilityState in @border-empires/shared. */
  visibilityState?: VisibilityState;
  ownershipClearOnly?: boolean;
  /** One-shot combat-broadcast payload (JSON-stringified CombatBroadcastPayload) — see simulation.proto's combat_json doc comment. */
  combatJson?: string | undefined;
  // Internal filter hint, never sent to the wire (proto-serialization.ts only
  // forwards fields it knows about): forces tile-delta-visibility-filter.ts to
  // deliver the FULL delta to this one playerId even if the tile just fell
  // outside their fog-of-war coverage — e.g. a player who just lost a tile in
  // combat (their origin overrun, or their target captured) needs to see that
  // tile's resolved state, including any muster flag being cleared, even
  // though losing ownership may have simultaneously dropped their vision of
  // it. See runtime-lock-resolution.ts's resolveLostOrigin/resolveLock. Also
  // accepts an array when two parties both need it forced (e.g. a deep
  // capture: both the attacker and the previous owner may lack live coverage
  // of the tile) -- one delta object, not one per forced viewer.
  forceVisibleForPlayerId?: string | readonly string[] | undefined;
} & TileOverlayJsonFields;
