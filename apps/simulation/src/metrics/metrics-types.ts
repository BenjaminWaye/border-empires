import type { QueueLane } from "../command-lane/command-lane.js";
import { DURABLE_COMMAND_TYPES, type CommandEnvelope } from "@border-empires/sim-protocol";
import {
  AUTOMATION_NOOP_REASONS,
  AUTOMATION_PREPLAN_PROGRESS_STATES,
  AUTOMATION_PREPLAN_REASONS,
  type AutomationNoopReason,
  type AutomationPreplanProgressState,
  type AutomationPreplanReason
} from "../ai/automation-command-planner.js";
import { DECISION_CLASSES, type DecisionClass } from "../ai/utility/decisions.js";
import type { QuantileSample } from "./metrics-format.js";
import type { EconomicSynergySummary } from "../ai/build/economic-synergy-diagnostics.js";

export { DURABLE_COMMAND_TYPES, DECISION_CLASSES };
export type {
  QueueLane,
  AutomationNoopReason,
  AutomationPreplanProgressState,
  AutomationPreplanReason,
  DecisionClass,
  QuantileSample
};
export {
  AUTOMATION_NOOP_REASONS,
  AUTOMATION_PREPLAN_PROGRESS_STATES,
  AUTOMATION_PREPLAN_REASONS
};

export const LANES: QueueLane[] = ["human_interactive", "human_noninteractive", "system", "ai"];

export type TickSource = "ai" | "system";
export type PrepareMetricSource = "prepare" | "spawn";
export type DurableCommandType = CommandEnvelope["type"];

// Phases emitted by both the AI worker AND the bridge in ai-command-producer-
// worker.ts. After surfacing the planner_* phases first, the staging soak
// showed planner_total p99 = 4ms while sim_tick_duration_ms.ai p99 = 5,000ms+.
// The 5s is therefore in the BRIDGE (per-player request_plan_round_trip,
// sync_players_*, tile_delta_*, submit_command) not the planner itself.
// We surface all phases so we can localise the remaining cost precisely.
export const AI_PLANNER_PHASES = [
  // Worker-side (inside the planner thread).
  "resolve_player_tiles",
  "planner_choose_frontier",
  "planner_summarize_frontier",
  "planner_total",
  // Frontier-analysis sub-phases (PR 1 measurement — cost-cap plan).
  "analyze_iter_total",
  "analyze_per_candidate",
  "analyze_neighbor_lookups",
  "analyze_score_calc",
  // Bridge-side (main thread, wrapping each worker round-trip).
  "request_plan_round_trip",
  "sync_players_export",
  // Kept for back-compat with existing dashboards/alerts. Equals
  // replace_players + relevant_set_alloc (its pre-split scope) — does NOT
  // include unseen_scan or export_unseen_tiles, which were always measured
  // separately as "the backfill loop after relevance". Split sub-phases added
  // 2026-05-24 so prod evidence can pinpoint which is causing
  // sim_tick_duration_ms p95 = 7s.
  "sync_players_relevance",
  "sync_players_replace_players",
  // Fires once per player per incremental delta application (not full rebuild).
  // durationMs = number of dirty tiles processed (repurposed — timing is
  // subsumed in sync_players_replace_players). A silent counter means the
  // incremental path isn't firing; replace_players p99 staying high confirms.
  "sync_players_incremental_delta",
  "sync_players_relevant_set_alloc",
  "sync_players_unseen_scan",
  "sync_players_export_unseen_tiles",
  "sync_players_post",
  "sync_players_total",
  "tile_delta_merge",
  "tile_delta_post",
  "tile_delta_sync",
  "submit_command"
] as const;
export type AiPlannerPhase = (typeof AI_PLANNER_PHASES)[number];

// Phases passed to trackSyncMainThreadTask / mainThreadTasks.trackSync
// throughout runtime.ts and simulation-service.ts. These already had solid
// attribution via the event_loop_blocked log payload (mainThreadTasks.recentSince),
// but that's an in-memory ring buffer surfaced only through stdout logs with
// ~9min retention on Fly — a live incident (2026-07-22) traced a 20s+ gateway
// stall to town_network_rebuild / tile_yield_economy_context_rebuild stacking
// across many players, and the only way to see that was catching the log
// live. Track them here too so the same signal survives as a queryable
// Prometheus quantile, like every other per-phase timing in this file.
export const MAIN_THREAD_TASK_PHASES = [
  "ai_export_planner_player_views",
  "ai_export_planner_world_view",
  "ai_export_tiles_for_keys",
  "apply_economy_accrual",
  "cached_economy_snapshot_rebuild",
  "classify_visibility_for_player",
  "command_execution",
  "runtime_submit_command",
  "snapshot_materialize_inline",
  "system_export_barb_activation_visible_union",
  "system_export_planner_player_views",
  "system_export_planner_world_view",
  "system_get_barb_activation_vision_signature",
  "tick_orphan_lock_sweep",
  "tick_population_growth",
  "tick_manpower_full_alerts",
  "tick_watched_muster_tiles",
  "tick_watchtower_reveals",
  "tick_aether_shields",
  "tick_side_tickers",
  "tick_waypoint_drain",
  "tile_delta_fanout",
  "tile_yield_economy_context_rebuild",
  "town_network_rebuild"
] as const;
export type MainThreadTaskPhase = (typeof MAIN_THREAD_TASK_PHASES)[number];

export const AI_TICK_THROTTLE_REASONS = [
  "adaptive",
  "budget",
  "loop_lag",
  "plan_timeout",
  "season_ended",
  "season_pending",
  "checkpoint_in_flight",
  // An AI turn ended (ai-turn-schedule.ts): it sleeps until its next manpower refill. Counted once per turn, not per skipped tick.
  "turn_ended"
] as const;
export type AiTickThrottleReason = (typeof AI_TICK_THROTTLE_REASONS)[number];

export type SimulationSnapshotMetricSample = {
  trigger: string;
  playerId: string;
  fullVisibility: number;
  seasonEnded: number;
  tileCount: number;
  snapshotJsonBytes: number;
  tilesJsonBytes: number;
  worldStatusJsonBytes: number;
  cacheEntries: number;
  cacheBytes: number;
  rssMb: number;
  heapUsedMb: number;
};

export type SimulationMetricsSnapshot = {
  simAfcState?: import("./metrics-afc.js").AfcStateStats;
  simEventLoopMaxMs: number;
  simOwnedTilesTotal: number;
  simMaxEmpireTiles: number;
  /** Planetary Defense tiles in camps, live camps (capped at MAX_PLANETARY_DEFENSE_CAMPS), awake camps, and
   *  the camp index's dirty set; plus counters for awake-count drift (a missed coverage edge) and land collapsed. */
  simBarbarianTiles: number;
  simBarbarianCamps: number;
  simBarbarianAwakeCamps: number;
  simBarbarianDirtyCamps: number;
  simBarbarianCampAwakeDriftTotal: number;
  simBarbarianCampTilesReleasedTotal: number;
  simManpowerCapBootstrapRestampedTotal: number;
  simTerritoryFlipLogEntries: number;
  simCombatManpowerLogEntries: number;
  simPersonalImpactLogEntries: number;
  simPersonalImpactLogCapHitsTotal: number;
  simMilitaryBuildLogEntries: number;
  simMilitaryBuildLogCapHitsTotal: number;
  simEventLoopDelayMs: QuantileSample;
  simTickDurationMs: Record<TickSource, QuantileSample>;
  simPreparePlayerLatencyMs: Record<PrepareMetricSource, QuantileSample>;
  simHumanInteractiveBacklogMs: number;
  simAiQueueBacklogMs: number;
  simSystemQueueBacklogMs: number;
  simHumanNoninteractiveQueueBacklogMs: number;
  /** commandApplyTracker FIFO evictions (counter); >0 means commands are never resolving (see command-apply-tracker.ts). */
  simCommandApplyTrackEvictedTotal: number;
  simAiAutopilotEnabled: number;
  simAiAutopilotPlayerCount: number;
  simAiPlannerBreaches: number;
  simAiDryRunSkippedTotal: number;
  simGlobalStatusBroadcastCoalescedTotal: number;
  simSnapshotPruneFailedTotal: number;
  /** Durable-persistence writes skipped for ephemeral view-toggle commands (WATCH_MUSTER/UNWATCH_MUSTER).
   * These only mutate in-memory watch state and are meaningless after a restart, so their QUEUED rows are
   * never written — previously every one after a player's first collided with UNIQUE(player_id, client_seq). */
  simEphemeralCommandPersistSkippedTotal: number;
  /** Persistence writes rejected by a SQLite constraint (e.g. UNIQUE on (player_id, client_seq)). Deterministic,
   * so it is deliberately non-fatal — the command is skipped rather than crash-looping the process. A non-zero,
   * still-climbing value after the client_seq DB-max seeding fix means a new collision source has appeared. */
  simPersistenceConstraintViolationTotal: number;
  /** In-flight sqlite-writer-channel messages (gauge). Growing without bound means the writer worker is falling behind. */
  simWriterQueueDepth: number;
  /** Times post() awaited drain because the queue hit its depth cap; 0 means backpressure never engaged. */
  simWriterQueueBackpressureWaitTotal: number;
  /** Entries in the replay cache embedded in each snapshot (gauge; was 122k pre-#615). */
  simReplayRecordedCommandHistory: number;
  /** Replay-cache hard-cap evictions; >0 means a server commandId prefix is leaking past the denylist. */
  simReplayHistoryEvictedTotal: number;
  /** Server-generated events excluded from replay tracking (counter). */
  simReplayServerEventsSkippedTotal: number;
  /** Commands held by the in-memory persistence log (gauge); bounded at ~125% of its cap (PR #2230). */
  simInMemoryPersistenceCommands: number;
  /** Events held by the in-memory persistence log (gauge); bounded at ~125% of its cap (PR #2230). */
  simInMemoryPersistenceEvents: number;
  /** Entries evicted from the in-memory persistence log (counter); 0 under load means the bound never engages. */
  simInMemoryPersistenceEvictedTotal: number;
  simLoginExportPausedDrainTotal: number;
  simAiCommandCapSkippedTotal: number;
  simAiExpandDisabledTotal: number;
  simAiBuildDisabledTotal: number;
  simAiBroadFallbackSkipped: Record<string, number>;
  simAiNarrowAnalyzeCapped: Record<string, number>;
  // ai-spatial-focus.ts's per-tick cap, as seen by the planner: front size
  // (0/undefined-per-player-key means the cap is silently disabled for that
  // player — either no territory, or focusFrontTileKeys arrived empty) and
  // how often the front excluded every candidate, forcing an unfiltered
  // fallback scan (a persistently high rate here means zero CPU savings for
  // that player despite the cap being wired). See PR #1954.
  simAiFocusFrontSize: Record<string, number>;
  simAiFocusFallbackTotal: Record<string, number>;
  // ai/ai-defence-threat.ts: 1 while an AI House is threatened; recent-attack tracker size and evictions.
  simAiDefenceThreatened: Record<string, number>;
  simAiRecentAttackTrackerSize: number;
  simAiRecentAttackTrackerEvictedTotal: number;
  simAiBorderScanTruncatedTotal: number;
  simAiCommandTotalByType: Record<DurableCommandType, number>;
  simAiCommandRejectedTotalByType: Record<DurableCommandType, number>;
  // Coarse rejection triage: the runtime's rejectCommand code (e.g.
  // "BUILD_INVALID", "INSUFFICIENT_GOLD"), not broken down by command type —
  // cross-reference with simAiCommandRejectedTotalByType to narrow down
  // which command type is producing which code when one type dominates.
  simAiCommandRejectedCodeTotal: Record<string, number>;
  simAiCommandRecent: string[];
  simAiPreplanTotalByReason: Record<AutomationPreplanReason, number>;
  simAiPreplanRecent: string[];
  simAiPreplanProgressTotalByState: Record<AutomationPreplanProgressState, number>;
  simAiPreplanProgressRecent: string[];
  simAiNoopTotalByReason: Record<AutomationNoopReason, number>;
  simAiNoopRecent: string[];
  simAiNoFrontierRecent: string[];
  simAiTickThrottledTotal: Record<AiTickThrottleReason, number>;
  simAiCurrentTickIntervalMs: number;
  simAiBudgetUsedMs: number;
  simAiPlannerPhaseMs: Record<AiPlannerPhase, QuantileSample>;
  simMainThreadTaskMs: Record<MainThreadTaskPhase, QuantileSample>;
  // Per-runtime-drain histogram. submit_command on the bridge measured 92-319ms
  // p99, which we now know was the drain that runs as a microtask after each
  // submitDurableCommand. This histogram measures the drain directly:
  // durationMs is total wall clock for the drain; jobsPerCall is how many
  // command-runs were processed in that drain (so ms/job ≈ durationMs/jobs).
  // Per-lane breakdown reveals which lane's command-apply work dominates.
  simRuntimeDrainMs: QuantileSample;
  simRuntimeDrainJobsPerCall: QuantileSample;
  simRuntimeDrainMsByLane: Record<QueueLane, QuantileSample>;
  // Per-command-type apply latency. The drain processes 1 job per call,
  // so this is effectively the cost of one apply (apply_attack, apply_settle,
  // etc.). Only command types we've actually seen get an entry — saves the
  // histogram from carrying ~30 zero-valued types on every metrics sample.
  simRuntimeApplyMsByCommandType: Record<string, QuantileSample>;
  // Inner-loop breakdown for the runtime apply path.
  // Splits the per-call wall clock into yield computation vs tile-delta
  simCheckpointRssMb: number;
  simCheckpointExportMs: QuantileSample;
  simCpuPercent: number;
  simHeapUsedMb: number;
  simHeapTotalMb: number;
  simGcPauseMs: QuantileSample;
  simCommandAcceptLatencyMsByLane: Record<QueueLane, QuantileSample>;
  simEventStoreWriteMs: QuantileSample;
  simSnapshotTileCount: QuantileSample;
  simSnapshotJsonBytes: QuantileSample;
  simSnapshotTilesJsonBytes: QuantileSample;
  simSnapshotCacheEntries: number;
  simSnapshotCacheBytes: number;
  simSnapshotRecent: SimulationSnapshotMetricSample[];
  // Per-player timestamp of last accepted AI command (ms since epoch, 0 = never).
  // Used to detect frozen AI players: a player with no accepted command for
  // several minutes while autopilot is enabled has stalled.
  simAiLastCommandAcceptedAtMs: Record<string, number>;
  simMusterRemoteAttackTotal: number;
  simMusterRemoteBlockedTotal: number;
  simMusterRemoteBlockedBarbarianTotal: number;
  simOwnershipChangeAlertSkippedSettlementTierTotal: number;
  simSeasonEndSnapshotWarmTotal: number;
  simSeasonEndSnapshotWarmFailedTotal: number;
  /** Full-visibility snapshots built inline (worker pool bypassed to avoid 202k-tile structured-clone block). */
  simFullVisInlineBuildTotal: number;
  simAutoFillTilesTotal: number;
  simGuestJoinRejectedFullTotal: number;
  simGuestUpgradedTotal: number;
  simSeasonGuestPlayers: number;
  /** Economy accruals where an inactive (>24h) human's converter gold upkeep was netted against income. */
  simUpkeepNettedWhileIncomePausedTotal: number;
  /** Season-summary recomputes discarded because a season rollover swapped the runtime mid-export. */
  simSummaryRecomputeStaleRuntimeTotal: number;
  /** auth_recovery respawn placed via ensurePlayerHasSpawnTerritory (overwrites the player's prior empire). */
  simAuthRecoveryRespawnTotal: number;
  /** auth_recovery respawn suppressed by the world-sanity guard (ctx.tiles empty at check time). */
  simAuthRecoveryRespawnGuardedTotal: number;
  /** Rally-linked spawns placed (denominator for the fallback counter). */
  simRallySpawnTotal: number;
  /** Rally-linked spawns that landed outside RALLY_SPAWN_RADIUS of the inviter. */
  simRallySpawnFallbackTotal: number;
  /** Human joins placed at a site 20-35 tiles from the nearest AI House. */
  simSpawnAiBandHitTotal: number;
  /** Human joins with no site in the band, placed at the site whose AI distance is nearest it. */
  simSpawnAiBandNearestFallbackTotal: number;
  /** Human joins on a map with no AI House land, placed at the site farthest from every empire. */
  simSpawnAiBandNoAiFallbackTotal: number;
  /** Counter per objective kind acted on (neutral_value / enemy / none). */
  simAiExpansionObjectiveTotalByKind: Record<string, number>;
  /** Exploration-only relay beacon candidates rejected, per rule (ai/relay-beacon-site-rules.ts). */
  simAiRelayBeaconSiteSkippedTotalByReason: { spacing: number };
  /** Counter per utility DecisionClass acted on. */
  simAiUtilityActionClassTotalByClass: Record<DecisionClass, number>;
  simAiUtilityDecisionRecent: string[];
  /** Post-season proto-tile cache hits (same seasonId reused, no re-map). */
  simPostSeasonProtoTileCacheHitTotal: number;
  /** Post-season proto-tile cache misses (first map or new season). */
  simPostSeasonProtoTileCacheMissTotal: number;
  /** Current gold per AI player (gauge), sampled once/sec from exportPlayerDebugSnapshot — see metrics-ai-player-state.ts for why this is a gauge, not a spend counter. */
  simAiPlayerGoldGauge: Record<string, number>;
  /** Empire gold storage cap per AI player (gauge) — Math.max(EMPIRE_STORAGE_FLOOR.GOLD, goldIncomePerMinute * STORAGE_MINUTES), same formula as runtime-empire-storage.ts. */
  simAiPlayerGoldCapacityGauge: Record<string, number>;
  /** Settled tile count per AI player (gauge). */
  simAiPlayerSettledTilesGauge: Record<string, number>;
  /** Owned (territory) tile count per AI player (gauge). */
  simAiPlayerOwnedTilesGauge: Record<string, number>;
  /** EXPAND commands accepted per AI player (counter) — the one growth-relevant command type tracked per-player; SETTLE/BUILD are not (see metrics-ai-player-state.ts). */
  simAiExpandTotalByPlayer: Record<string, number>;
  /** Pool manpower per AI player (gauge, as last applied). With the muster gauges below: is a flag holding the pool near zero and starving builds? */
  simAiPlayerManpowerGauge: Record<string, number>;
  simAiPlayerManpowerCapGauge: Record<string, number>;
  simAiPlayerManpowerRegenPerMinuteGauge: Record<string, number>;
  /** Active muster flags per AI player (gauge). */
  simAiPlayerMusterFlagsGauge: Record<string, number>;
  /** Manpower staged inside the player's muster flags (gauge) — already out of the pool. */
  simAiPlayerMusterStagedManpowerGauge: Record<string, number>;
  /** Sum of the player's flag caps (gauge); capacity - staged = headroom the muster tick can still pull from the pool. */
  simAiPlayerMusterFlagCapacityGauge: Record<string, number>;
  /** Stacking/amplifier counts per AI player (gauges) — docs/ai-economic-synergy-plan.md. */
  simAiPlayerSynergyGauge: Record<string, EconomicSynergySummary>;
};
