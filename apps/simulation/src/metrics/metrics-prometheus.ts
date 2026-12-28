import { formatMetricValue } from "./metrics-format.js";
import { renderAwayLandPrometheusLines } from "../welcome-back/away-land.js";
import { renderEncirclementPrometheusLines } from "../encirclement/encirclement-metrics.js";
import { renderMusterMarchPrometheusLines } from "../runtime-muster-tick/muster-march-metrics.js";
import { renderAiArmsPrometheusLines } from "./metrics-ai-arms.js";
import { renderMusterFillPausePrometheusLines } from "../runtime-muster-tick/muster-fill-pause.js";
import { renderTownFedRefreshPrometheusLines } from "../town-fed-heal/town-fed-refresh.js";
import { renderStrandedFrontierPrometheusLines } from "../stranded-frontier/stranded-frontier-metrics.js";
import { renderAiEnvoyRevealPrometheusLines } from "../ai-envoy-reveal/ai-envoy-reveal.js";
import { renderScoutSurveyBountyPrometheusLines } from "../scout-drone/scout-drone-survey-bounty.js";
import { renderAiScoutFlightPrometheusLines } from "../scout-drone/ai-scout-flights.js";
import { renderHouseSightingPrometheusLines } from "../scout-drone/house-sightings.js";
import { renderScoutTownRefillPrometheusLines } from "../scout-drone/scout-drone-town-refill.js";
import { renderScoutDockedRefundPrometheusLines } from "../scout-drone/scout-drone-docked-refund.js";
import {
  AI_PLANNER_PHASES,
  AI_TICK_THROTTLE_REASONS,
  AUTOMATION_NOOP_REASONS,
  AUTOMATION_PREPLAN_PROGRESS_STATES,
  AUTOMATION_PREPLAN_REASONS,
  DECISION_CLASSES,
  DURABLE_COMMAND_TYPES,
  LANES,
  MAIN_THREAD_TASK_PHASES,
  type SimulationMetricsSnapshot
} from "./metrics-types.js";
import { renderAiSynergyPrometheusLines } from "./metrics-ai-synergy-prometheus.js";

export const renderPrometheus = (sample: SimulationMetricsSnapshot): string => {
  const afcLines = Object.entries(sample.simAfcState ?? {}).map(([key, value]) => {
    const metric = `sim_afc_${key.replace(/[A-Z]/g, char => `_${char.toLowerCase()}`)}`;
    return `# TYPE ${metric} ${key.endsWith("Evictions") || key.endsWith("Hits") ? "counter" : "gauge"}\n${metric} ${formatMetricValue(value)}`;
  });
  const lines = [
    ...afcLines,
    "# TYPE sim_event_loop_max_ms gauge",
    `sim_event_loop_max_ms ${formatMetricValue(sample.simEventLoopMaxMs)}`,
    "# TYPE sim_owned_tiles_total gauge",
    `sim_owned_tiles_total ${formatMetricValue(sample.simOwnedTilesTotal)}`,
    "# TYPE sim_max_empire_tiles gauge",
    `sim_max_empire_tiles ${formatMetricValue(sample.simMaxEmpireTiles)}`,
    "# TYPE sim_barbarian_tiles gauge",
    `sim_barbarian_tiles ${formatMetricValue(sample.simBarbarianTiles)}`,
    "# TYPE sim_barbarian_camps gauge",
    `sim_barbarian_camps ${formatMetricValue(sample.simBarbarianCamps)}`,
    "# TYPE sim_barbarian_awake_camps gauge",
    `sim_barbarian_awake_camps ${formatMetricValue(sample.simBarbarianAwakeCamps)}`,
    "# TYPE sim_barbarian_dirty_camps gauge",
    `sim_barbarian_dirty_camps ${formatMetricValue(sample.simBarbarianDirtyCamps)}`,
    "# TYPE sim_barbarian_camp_awake_drift_total counter",
    `sim_barbarian_camp_awake_drift_total ${formatMetricValue(sample.simBarbarianCampAwakeDriftTotal)}`,
    "# TYPE sim_barbarian_camp_tiles_released_total counter",
    `sim_barbarian_camp_tiles_released_total ${formatMetricValue(sample.simBarbarianCampTilesReleasedTotal)}`,
    "# TYPE sim_manpower_cap_bootstrap_restamped_total counter",
    `sim_manpower_cap_bootstrap_restamped_total ${formatMetricValue(sample.simManpowerCapBootstrapRestampedTotal)}`,
    "# TYPE sim_territory_flip_log_entries gauge",
    `sim_territory_flip_log_entries ${formatMetricValue(sample.simTerritoryFlipLogEntries)}`,
    "# TYPE sim_combat_manpower_log_entries gauge",
    `sim_combat_manpower_log_entries ${formatMetricValue(sample.simCombatManpowerLogEntries)}`,
    "# TYPE sim_personal_impact_log_entries gauge",
    `sim_personal_impact_log_entries ${formatMetricValue(sample.simPersonalImpactLogEntries)}`,
    "# TYPE sim_personal_impact_log_cap_hits_total counter",
    `sim_personal_impact_log_cap_hits_total ${formatMetricValue(sample.simPersonalImpactLogCapHitsTotal)}`,
    "# TYPE sim_military_build_log_entries gauge",
    `sim_military_build_log_entries ${formatMetricValue(sample.simMilitaryBuildLogEntries)}`,
    "# TYPE sim_military_build_log_cap_hits_total counter",
    `sim_military_build_log_cap_hits_total ${formatMetricValue(sample.simMilitaryBuildLogCapHitsTotal)}`,
    "# TYPE sim_event_loop_delay_ms gauge",
    `sim_event_loop_delay_ms{quantile=\"p50\"} ${formatMetricValue(sample.simEventLoopDelayMs.p50)}`,
    `sim_event_loop_delay_ms{quantile=\"p95\"} ${formatMetricValue(sample.simEventLoopDelayMs.p95)}`,
    `sim_event_loop_delay_ms{quantile=\"p99\"} ${formatMetricValue(sample.simEventLoopDelayMs.p99)}`,
    "# TYPE sim_tick_duration_ms gauge",
    `sim_tick_duration_ms{source=\"ai\",quantile=\"p50\"} ${formatMetricValue(sample.simTickDurationMs.ai.p50)}`,
    `sim_tick_duration_ms{source=\"ai\",quantile=\"p95\"} ${formatMetricValue(sample.simTickDurationMs.ai.p95)}`,
    `sim_tick_duration_ms{source=\"ai\",quantile=\"p99\"} ${formatMetricValue(sample.simTickDurationMs.ai.p99)}`,
    `sim_tick_duration_ms{source=\"system\",quantile=\"p50\"} ${formatMetricValue(sample.simTickDurationMs.system.p50)}`,
    `sim_tick_duration_ms{source=\"system\",quantile=\"p95\"} ${formatMetricValue(sample.simTickDurationMs.system.p95)}`,
    `sim_tick_duration_ms{source=\"system\",quantile=\"p99\"} ${formatMetricValue(sample.simTickDurationMs.system.p99)}`,
    "# TYPE sim_prepare_player_latency_ms gauge",
    `sim_prepare_player_latency_ms{source=\"prepare\",quantile=\"p50\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.prepare.p50)}`,
    `sim_prepare_player_latency_ms{source=\"prepare\",quantile=\"p95\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.prepare.p95)}`,
    `sim_prepare_player_latency_ms{source=\"prepare\",quantile=\"p99\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.prepare.p99)}`,
    `sim_prepare_player_latency_ms{source=\"spawn\",quantile=\"p50\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.spawn.p50)}`,
    `sim_prepare_player_latency_ms{source=\"spawn\",quantile=\"p95\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.spawn.p95)}`,
    `sim_prepare_player_latency_ms{source=\"spawn\",quantile=\"p99\"} ${formatMetricValue(sample.simPreparePlayerLatencyMs.spawn.p99)}`,
    "# TYPE sim_human_interactive_backlog_ms gauge",
    `sim_human_interactive_backlog_ms ${formatMetricValue(sample.simHumanInteractiveBacklogMs)}`,
    "# TYPE sim_ai_queue_backlog_ms gauge",
    `sim_ai_queue_backlog_ms ${formatMetricValue(sample.simAiQueueBacklogMs)}`,
    "# TYPE sim_system_queue_backlog_ms gauge",
    `sim_system_queue_backlog_ms ${formatMetricValue(sample.simSystemQueueBacklogMs)}`,
    "# TYPE sim_human_noninteractive_queue_backlog_ms gauge",
    `sim_human_noninteractive_queue_backlog_ms ${formatMetricValue(sample.simHumanNoninteractiveQueueBacklogMs)}`,
    "# TYPE sim_command_apply_track_evicted_total counter",
    `sim_command_apply_track_evicted_total ${formatMetricValue(sample.simCommandApplyTrackEvictedTotal)}`,
    "# TYPE sim_ai_autopilot_enabled gauge",
    `sim_ai_autopilot_enabled ${formatMetricValue(sample.simAiAutopilotEnabled)}`,
    "# TYPE sim_ai_autopilot_player_count gauge",
    `sim_ai_autopilot_player_count ${formatMetricValue(sample.simAiAutopilotPlayerCount)}`,
    "# TYPE sim_ai_planner_breaches counter",
    `sim_ai_planner_breaches ${formatMetricValue(sample.simAiPlannerBreaches)}`,
    "# TYPE sim_ai_dry_run_skipped_total counter",
    `sim_ai_dry_run_skipped_total ${formatMetricValue(sample.simAiDryRunSkippedTotal)}`,
    "# TYPE sim_global_status_broadcast_coalesced_total counter",
    `sim_global_status_broadcast_coalesced_total ${formatMetricValue(sample.simGlobalStatusBroadcastCoalescedTotal)}`,
    "# TYPE sim_snapshot_prune_failed_total counter",
    `sim_snapshot_prune_failed_total ${formatMetricValue(sample.simSnapshotPruneFailedTotal)}`,
    "# TYPE sim_ephemeral_command_persist_skipped_total counter",
    `sim_ephemeral_command_persist_skipped_total ${formatMetricValue(sample.simEphemeralCommandPersistSkippedTotal)}`,
    "# TYPE sim_persistence_constraint_violation_total counter",
    `sim_persistence_constraint_violation_total ${formatMetricValue(sample.simPersistenceConstraintViolationTotal)}`,
    "# TYPE sim_writer_queue_depth gauge",
    `sim_writer_queue_depth ${formatMetricValue(sample.simWriterQueueDepth)}`,
    "# TYPE sim_writer_queue_backpressure_wait_total counter",
    `sim_writer_queue_backpressure_wait_total ${formatMetricValue(sample.simWriterQueueBackpressureWaitTotal)}`,
    "# TYPE sim_replay_recorded_command_history gauge",
    `sim_replay_recorded_command_history ${formatMetricValue(sample.simReplayRecordedCommandHistory)}`,
    "# TYPE sim_replay_history_evicted_total counter",
    `sim_replay_history_evicted_total ${formatMetricValue(sample.simReplayHistoryEvictedTotal)}`,
    "# TYPE sim_replay_server_events_skipped_total counter",
    `sim_replay_server_events_skipped_total ${formatMetricValue(sample.simReplayServerEventsSkippedTotal)}`,
    "# TYPE sim_inmemory_persistence_commands gauge",
    `sim_inmemory_persistence_commands ${formatMetricValue(sample.simInMemoryPersistenceCommands)}`,
    "# TYPE sim_inmemory_persistence_events gauge",
    `sim_inmemory_persistence_events ${formatMetricValue(sample.simInMemoryPersistenceEvents)}`,
    "# TYPE sim_inmemory_persistence_evicted_total counter",
    `sim_inmemory_persistence_evicted_total ${formatMetricValue(sample.simInMemoryPersistenceEvictedTotal)}`,
    "# TYPE sim_login_export_paused_drain_total counter",
    `sim_login_export_paused_drain_total ${formatMetricValue(sample.simLoginExportPausedDrainTotal)}`,
    "# TYPE sim_ai_command_cap_skipped_total counter",
    `sim_ai_command_cap_skipped_total ${formatMetricValue(sample.simAiCommandCapSkippedTotal)}`,
    "# TYPE sim_ai_expand_disabled_total counter",
    `sim_ai_expand_disabled_total ${formatMetricValue(sample.simAiExpandDisabledTotal)}`,
    "# TYPE sim_ai_build_disabled_total counter",
    `sim_ai_build_disabled_total ${formatMetricValue(sample.simAiBuildDisabledTotal)}`,
    "# TYPE sim_ai_tick_throttled_total counter",
    "# TYPE sim_ai_current_tick_interval_ms gauge",
    `sim_ai_current_tick_interval_ms ${formatMetricValue(sample.simAiCurrentTickIntervalMs)}`,
    "# TYPE sim_ai_budget_used_ms gauge",
    `sim_ai_budget_used_ms ${formatMetricValue(sample.simAiBudgetUsedMs)}`,
    "# TYPE sim_ai_broad_fallback_skipped_total counter",
    "# TYPE sim_ai_narrow_analyze_capped_total counter",
    "# TYPE sim_ai_command_total counter",
    "# TYPE sim_ai_preplan_total counter",
    "# TYPE sim_ai_preplan_progress_total counter",
    "# TYPE sim_ai_noop_total counter",
    "# TYPE sim_checkpoint_export_ms gauge",
    `sim_checkpoint_export_ms{quantile="p50"} ${formatMetricValue(sample.simCheckpointExportMs.p50)}`,
    `sim_checkpoint_export_ms{quantile="p95"} ${formatMetricValue(sample.simCheckpointExportMs.p95)}`,
    `sim_checkpoint_export_ms{quantile="p99"} ${formatMetricValue(sample.simCheckpointExportMs.p99)}`,
    "# TYPE sim_checkpoint_rss_mb gauge",
    `sim_checkpoint_rss_mb ${formatMetricValue(sample.simCheckpointRssMb)}`,
    "# TYPE sim_cpu_percent gauge",
    `sim_cpu_percent ${formatMetricValue(sample.simCpuPercent)}`,
    "# TYPE sim_heap_used_mb gauge",
    `sim_heap_used_mb ${formatMetricValue(sample.simHeapUsedMb)}`,
    "# TYPE sim_heap_total_mb gauge",
    `sim_heap_total_mb ${formatMetricValue(sample.simHeapTotalMb)}`,
    "# TYPE sim_gc_pause_ms gauge",
    `sim_gc_pause_ms{quantile=\"p50\"} ${formatMetricValue(sample.simGcPauseMs.p50)}`,
    `sim_gc_pause_ms{quantile=\"p95\"} ${formatMetricValue(sample.simGcPauseMs.p95)}`,
    `sim_gc_pause_ms{quantile=\"p99\"} ${formatMetricValue(sample.simGcPauseMs.p99)}`,
    "# TYPE sim_event_store_write_ms gauge",
    `sim_event_store_write_ms{quantile=\"p50\"} ${formatMetricValue(sample.simEventStoreWriteMs.p50)}`,
    `sim_event_store_write_ms{quantile=\"p95\"} ${formatMetricValue(sample.simEventStoreWriteMs.p95)}`,
    `sim_event_store_write_ms{quantile=\"p99\"} ${formatMetricValue(sample.simEventStoreWriteMs.p99)}`,
    "# TYPE sim_ai_planner_phase_ms gauge",
    "# TYPE sim_main_thread_task_ms gauge",
    "# TYPE sim_runtime_drain_ms gauge",
    `sim_runtime_drain_ms{quantile=\"p50\"} ${formatMetricValue(sample.simRuntimeDrainMs.p50)}`,
    `sim_runtime_drain_ms{quantile=\"p95\"} ${formatMetricValue(sample.simRuntimeDrainMs.p95)}`,
    `sim_runtime_drain_ms{quantile=\"p99\"} ${formatMetricValue(sample.simRuntimeDrainMs.p99)}`,
    "# TYPE sim_runtime_drain_jobs_per_call gauge",
    `sim_runtime_drain_jobs_per_call{quantile=\"p50\"} ${formatMetricValue(sample.simRuntimeDrainJobsPerCall.p50)}`,
    `sim_runtime_drain_jobs_per_call{quantile=\"p95\"} ${formatMetricValue(sample.simRuntimeDrainJobsPerCall.p95)}`,
    `sim_runtime_drain_jobs_per_call{quantile=\"p99\"} ${formatMetricValue(sample.simRuntimeDrainJobsPerCall.p99)}`,
    "# TYPE sim_runtime_drain_ms_by_lane gauge",
    "# TYPE sim_runtime_apply_ms_by_command gauge",
    "# TYPE sim_command_accept_latency_ms gauge",
    "# TYPE sim_snapshot_tile_count gauge",
    `sim_snapshot_tile_count{quantile=\"p50\"} ${formatMetricValue(sample.simSnapshotTileCount.p50)}`,
    `sim_snapshot_tile_count{quantile=\"p95\"} ${formatMetricValue(sample.simSnapshotTileCount.p95)}`,
    `sim_snapshot_tile_count{quantile=\"p99\"} ${formatMetricValue(sample.simSnapshotTileCount.p99)}`,
    "# TYPE sim_snapshot_json_bytes gauge",
    `sim_snapshot_json_bytes{quantile=\"p50\"} ${formatMetricValue(sample.simSnapshotJsonBytes.p50)}`,
    `sim_snapshot_json_bytes{quantile=\"p95\"} ${formatMetricValue(sample.simSnapshotJsonBytes.p95)}`,
    `sim_snapshot_json_bytes{quantile=\"p99\"} ${formatMetricValue(sample.simSnapshotJsonBytes.p99)}`,
    "# TYPE sim_snapshot_tiles_json_bytes gauge",
    `sim_snapshot_tiles_json_bytes{quantile=\"p50\"} ${formatMetricValue(sample.simSnapshotTilesJsonBytes.p50)}`,
    `sim_snapshot_tiles_json_bytes{quantile=\"p95\"} ${formatMetricValue(sample.simSnapshotTilesJsonBytes.p95)}`,
    `sim_snapshot_tiles_json_bytes{quantile=\"p99\"} ${formatMetricValue(sample.simSnapshotTilesJsonBytes.p99)}`,
    "# TYPE sim_snapshot_cache_entries gauge",
    `sim_snapshot_cache_entries ${formatMetricValue(sample.simSnapshotCacheEntries)}`,
    "# TYPE sim_snapshot_cache_bytes gauge",
    `sim_snapshot_cache_bytes ${formatMetricValue(sample.simSnapshotCacheBytes)}`,
    "# TYPE sim_ai_last_command_accepted_at_ms gauge"
  ];

  for (const lane of LANES) {
    const laneSample = sample.simCommandAcceptLatencyMsByLane[lane];
    lines.push(`sim_command_accept_latency_ms{lane=\"${lane}\",quantile=\"p50\"} ${formatMetricValue(laneSample.p50)}`);
    lines.push(`sim_command_accept_latency_ms{lane=\"${lane}\",quantile=\"p95\"} ${formatMetricValue(laneSample.p95)}`);
    lines.push(`sim_command_accept_latency_ms{lane=\"${lane}\",quantile=\"p99\"} ${formatMetricValue(laneSample.p99)}`);
    const drainSample = sample.simRuntimeDrainMsByLane[lane];
    lines.push(`sim_runtime_drain_ms_by_lane{lane=\"${lane}\",quantile=\"p50\"} ${formatMetricValue(drainSample.p50)}`);
    lines.push(`sim_runtime_drain_ms_by_lane{lane=\"${lane}\",quantile=\"p95\"} ${formatMetricValue(drainSample.p95)}`);
    lines.push(`sim_runtime_drain_ms_by_lane{lane=\"${lane}\",quantile=\"p99\"} ${formatMetricValue(drainSample.p99)}`);
  }
  for (const phase of AI_PLANNER_PHASES) {
    const phaseSample = sample.simAiPlannerPhaseMs[phase];
    lines.push(`sim_ai_planner_phase_ms{phase=\"${phase}\",quantile=\"p50\"} ${formatMetricValue(phaseSample.p50)}`);
    lines.push(`sim_ai_planner_phase_ms{phase=\"${phase}\",quantile=\"p95\"} ${formatMetricValue(phaseSample.p95)}`);
    lines.push(`sim_ai_planner_phase_ms{phase=\"${phase}\",quantile=\"p99\"} ${formatMetricValue(phaseSample.p99)}`);
  }
  for (const phase of MAIN_THREAD_TASK_PHASES) {
    const phaseSample = sample.simMainThreadTaskMs[phase];
    lines.push(`sim_main_thread_task_ms{phase=\"${phase}\",quantile=\"p50\"} ${formatMetricValue(phaseSample.p50)}`);
    lines.push(`sim_main_thread_task_ms{phase=\"${phase}\",quantile=\"p95\"} ${formatMetricValue(phaseSample.p95)}`);
    lines.push(`sim_main_thread_task_ms{phase=\"${phase}\",quantile=\"p99\"} ${formatMetricValue(phaseSample.p99)}`);
  }
  for (const [commandType, commandSample] of Object.entries(sample.simRuntimeApplyMsByCommandType)) {
    lines.push(`sim_runtime_apply_ms_by_command{type=\"${commandType}\",quantile=\"p50\"} ${formatMetricValue(commandSample.p50)}`);
    lines.push(`sim_runtime_apply_ms_by_command{type=\"${commandType}\",quantile=\"p95\"} ${formatMetricValue(commandSample.p95)}`);
    lines.push(`sim_runtime_apply_ms_by_command{type=\"${commandType}\",quantile=\"p99\"} ${formatMetricValue(commandSample.p99)}`);
  }
  for (const commandType of DURABLE_COMMAND_TYPES) {
    lines.push(`sim_ai_command_total{type=\"${commandType}\"} ${formatMetricValue(sample.simAiCommandTotalByType[commandType] ?? 0)}`);
  }
  for (const commandType of DURABLE_COMMAND_TYPES) {
    lines.push(`sim_ai_command_rejected_total{type=\"${commandType}\"} ${formatMetricValue(sample.simAiCommandRejectedTotalByType[commandType] ?? 0)}`);
  }
  for (const [code, count] of Object.entries(sample.simAiCommandRejectedCodeTotal)) {
    lines.push(`sim_ai_command_rejected_code_total{code=\"${code}\"} ${formatMetricValue(count)}`);
  }
  for (const reason of AUTOMATION_PREPLAN_REASONS) {
    lines.push(`sim_ai_preplan_total{reason=\"${reason}\"} ${formatMetricValue(sample.simAiPreplanTotalByReason[reason])}`);
  }
  for (const state of AUTOMATION_PREPLAN_PROGRESS_STATES) {
    lines.push(`sim_ai_preplan_progress_total{state=\"${state}\"} ${formatMetricValue(sample.simAiPreplanProgressTotalByState[state])}`);
  }
  for (const reason of AUTOMATION_NOOP_REASONS) {
    lines.push(`sim_ai_noop_total{reason=\"${reason}\"} ${formatMetricValue(sample.simAiNoopTotalByReason[reason])}`);
  }
  for (const reason of AI_TICK_THROTTLE_REASONS) {
    lines.push(`sim_ai_tick_throttled_total{reason=\"${reason}\"} ${formatMetricValue(sample.simAiTickThrottledTotal[reason])}`);
  }
  for (const [playerId, count] of Object.entries(sample.simAiBroadFallbackSkipped)) {
    lines.push(`sim_ai_broad_fallback_skipped_total{playerId=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  for (const [playerId, count] of Object.entries(sample.simAiNarrowAnalyzeCapped)) {
    lines.push(`sim_ai_narrow_analyze_capped_total{playerId=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  // ai-spatial-focus.ts's per-tick cap (PR #1954): gauge of the synced focus
  // front size (0/absent means the cap is disabled for that player) and a
  // counter for how often the front excluded every candidate, forcing an
  // unfiltered fallback scan.
  for (const [playerId, size] of Object.entries(sample.simAiFocusFrontSize)) {
    lines.push(`sim_ai_focus_front_size{playerId=\"${playerId}\"} ${formatMetricValue(size)}`);
  }
  for (const [playerId, count] of Object.entries(sample.simAiFocusFallbackTotal)) {
    lines.push(`sim_ai_focus_fallback_total{playerId=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  for (const [playerId, threatened] of Object.entries(sample.simAiDefenceThreatened)) {
    lines.push(`sim_ai_defence_threatened{playerId=\"${playerId}\"} ${formatMetricValue(threatened)}`);
  }
  lines.push(`sim_ai_recent_attack_tracker_size ${formatMetricValue(sample.simAiRecentAttackTrackerSize)}`);
  lines.push(`sim_ai_recent_attack_tracker_evicted_total ${formatMetricValue(sample.simAiRecentAttackTrackerEvictedTotal)}`);
  lines.push(`sim_ai_border_scan_truncated_total ${formatMetricValue(sample.simAiBorderScanTruncatedTotal)}`);
  for (const [playerId, tsMs] of Object.entries(sample.simAiLastCommandAcceptedAtMs)) {
    lines.push(`sim_ai_last_command_accepted_at_ms{player_id=\"${playerId}\"} ${formatMetricValue(tsMs)}`);
  }
  lines.push(
    "# TYPE sim_muster_remote_attack_total counter",
    `sim_muster_remote_attack_total ${formatMetricValue(sample.simMusterRemoteAttackTotal)}`,
    "# TYPE sim_muster_remote_blocked_total counter",
    `sim_muster_remote_blocked_total ${formatMetricValue(sample.simMusterRemoteBlockedTotal)}`,
    "# TYPE sim_muster_remote_blocked_barbarian_total counter",
    `sim_muster_remote_blocked_barbarian_total ${formatMetricValue(sample.simMusterRemoteBlockedBarbarianTotal)}`,
    "# TYPE sim_ownership_change_alert_skipped_settlement_tier_total counter",
    `sim_ownership_change_alert_skipped_settlement_tier_total ${formatMetricValue(sample.simOwnershipChangeAlertSkippedSettlementTierTotal)}`,
    "# TYPE sim_season_end_snapshot_warm_total counter",
    `sim_season_end_snapshot_warm_total ${formatMetricValue(sample.simSeasonEndSnapshotWarmTotal)}`,
    "# TYPE sim_season_end_snapshot_warm_failed_total counter",
    `sim_season_end_snapshot_warm_failed_total ${formatMetricValue(sample.simSeasonEndSnapshotWarmFailedTotal)}`,
    "# TYPE sim_post_season_proto_tile_cache_hit_total counter",
    `sim_post_season_proto_tile_cache_hit_total ${formatMetricValue(sample.simPostSeasonProtoTileCacheHitTotal)}`,
    "# TYPE sim_post_season_proto_tile_cache_miss_total counter",
    `sim_post_season_proto_tile_cache_miss_total ${formatMetricValue(sample.simPostSeasonProtoTileCacheMissTotal)}`,
    "# TYPE sim_full_vis_inline_build_total counter",
    `sim_full_vis_inline_build_total ${formatMetricValue(sample.simFullVisInlineBuildTotal)}`,
    "# TYPE sim_auto_fill_tiles_total counter",
    `sim_auto_fill_tiles_total ${formatMetricValue(sample.simAutoFillTilesTotal)}`,
    "# TYPE sim_guest_join_rejected_full_total counter",
    `sim_guest_join_rejected_full_total ${formatMetricValue(sample.simGuestJoinRejectedFullTotal)}`,
    "# TYPE sim_guest_upgraded_total counter",
    `sim_guest_upgraded_total ${formatMetricValue(sample.simGuestUpgradedTotal)}`,
    "# TYPE sim_season_guest_players gauge",
    `sim_season_guest_players ${formatMetricValue(sample.simSeasonGuestPlayers)}`,
    "# TYPE sim_upkeep_netted_while_income_paused_total counter",
    `sim_upkeep_netted_while_income_paused_total ${formatMetricValue(sample.simUpkeepNettedWhileIncomePausedTotal)}`,
    "# TYPE sim_summary_recompute_stale_runtime_total counter",
    `sim_summary_recompute_stale_runtime_total ${formatMetricValue(sample.simSummaryRecomputeStaleRuntimeTotal)}`,
    "# TYPE sim_auth_recovery_respawn_total counter",
    `sim_auth_recovery_respawn_total ${formatMetricValue(sample.simAuthRecoveryRespawnTotal)}`,
    "# TYPE sim_auth_recovery_respawn_guarded_total counter",
    `sim_auth_recovery_respawn_guarded_total ${formatMetricValue(sample.simAuthRecoveryRespawnGuardedTotal)}`,
    "# TYPE sim_rally_spawn_total counter",
    `sim_rally_spawn_total ${formatMetricValue(sample.simRallySpawnTotal)}`,
    "# TYPE sim_rally_spawn_fallback_total counter",
    `sim_rally_spawn_fallback_total ${formatMetricValue(sample.simRallySpawnFallbackTotal)}`,
    "# TYPE sim_spawn_ai_band_hit_total counter",
    `sim_spawn_ai_band_hit_total ${formatMetricValue(sample.simSpawnAiBandHitTotal)}`,
    "# TYPE sim_spawn_ai_band_nearest_fallback_total counter",
    `sim_spawn_ai_band_nearest_fallback_total ${formatMetricValue(sample.simSpawnAiBandNearestFallbackTotal)}`,
    "# TYPE sim_spawn_ai_band_no_ai_fallback_total counter",
    `sim_spawn_ai_band_no_ai_fallback_total ${formatMetricValue(sample.simSpawnAiBandNoAiFallbackTotal)}`
  );
  lines.push("# TYPE sim_ai_expansion_objective_total counter");
  for (const [kind, count] of Object.entries(sample.simAiExpansionObjectiveTotalByKind)) {
    lines.push(`sim_ai_expansion_objective_total{kind=\"${kind}\"} ${formatMetricValue(count)}`);
  }
  lines.push(
    "# TYPE sim_ai_relay_beacon_site_skipped_total counter",
    `sim_ai_relay_beacon_site_skipped_total{reason=\"spacing\"} ${formatMetricValue(sample.simAiRelayBeaconSiteSkippedTotalByReason.spacing)}`
  );
  lines.push("# TYPE sim_ai_action_class_total counter");
  for (const cls of DECISION_CLASSES) {
    lines.push(`sim_ai_action_class_total{class=\"${cls}\"} ${formatMetricValue(sample.simAiUtilityActionClassTotalByClass[cls] ?? 0)}`);
  }
  // Per-AI-player growth/spend gauges + EXPAND counter (bounded to the fixed
  // AI roster). See metrics-ai-player-state.ts for why gold is a gauge, not a
  // spend counter, and why only EXPAND (not SETTLE/BUILD) is tracked per-player.
  lines.push("# TYPE sim_ai_player_gold gauge");
  for (const [playerId, gold] of Object.entries(sample.simAiPlayerGoldGauge)) {
    lines.push(`sim_ai_player_gold{player_id=\"${playerId}\"} ${formatMetricValue(gold)}`);
  }
  lines.push("# TYPE sim_ai_player_gold_capacity gauge");
  for (const [playerId, capacity] of Object.entries(sample.simAiPlayerGoldCapacityGauge)) {
    lines.push(`sim_ai_player_gold_capacity{player_id=\"${playerId}\"} ${formatMetricValue(capacity)}`);
  }
  lines.push("# TYPE sim_ai_player_settled_tiles gauge");
  for (const [playerId, count] of Object.entries(sample.simAiPlayerSettledTilesGauge)) {
    lines.push(`sim_ai_player_settled_tiles{player_id=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  lines.push("# TYPE sim_ai_player_owned_tiles gauge");
  for (const [playerId, count] of Object.entries(sample.simAiPlayerOwnedTilesGauge)) {
    lines.push(`sim_ai_player_owned_tiles{player_id=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  lines.push("# TYPE sim_ai_expand_total counter");
  for (const [playerId, count] of Object.entries(sample.simAiExpandTotalByPlayer)) {
    lines.push(`sim_ai_expand_total{player_id=\"${playerId}\"} ${formatMetricValue(count)}`);
  }
  lines.push("# TYPE sim_ai_player_manpower gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerManpowerGauge)) {
    lines.push(`sim_ai_player_manpower{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push("# TYPE sim_ai_player_manpower_cap gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerManpowerCapGauge)) {
    lines.push(`sim_ai_player_manpower_cap{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push("# TYPE sim_ai_player_manpower_regen_per_minute gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerManpowerRegenPerMinuteGauge)) {
    lines.push(`sim_ai_player_manpower_regen_per_minute{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push("# TYPE sim_ai_player_muster_flags gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerMusterFlagsGauge)) {
    lines.push(`sim_ai_player_muster_flags{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push("# TYPE sim_ai_player_muster_staged_manpower gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerMusterStagedManpowerGauge)) {
    lines.push(`sim_ai_player_muster_staged_manpower{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push("# TYPE sim_ai_player_muster_flag_capacity gauge");
  for (const [playerId, value] of Object.entries(sample.simAiPlayerMusterFlagCapacityGauge)) {
    lines.push(`sim_ai_player_muster_flag_capacity{player_id=\"${playerId}\"} ${formatMetricValue(value)}`);
  }
  lines.push(...renderAiSynergyPrometheusLines(sample.simAiPlayerSynergyGauge));

  lines.push(...renderStrandedFrontierPrometheusLines());
  lines.push(...renderEncirclementPrometheusLines());
  lines.push(...renderMusterMarchPrometheusLines());
  lines.push(...renderMusterFillPausePrometheusLines());
  lines.push(...renderAiArmsPrometheusLines());
  lines.push(...renderTownFedRefreshPrometheusLines());
  lines.push(...renderAiEnvoyRevealPrometheusLines());
  lines.push(...renderScoutTownRefillPrometheusLines(), ...renderScoutSurveyBountyPrometheusLines());
  lines.push(...renderAiScoutFlightPrometheusLines(), ...renderHouseSightingPrometheusLines());
  lines.push(...renderAwayLandPrometheusLines());
  lines.push(...renderScoutDockedRefundPrometheusLines());
  return lines.join("\n");
};
