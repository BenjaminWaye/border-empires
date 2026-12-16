import { describe, expect, it } from "vitest";

import { createSimulationMetrics } from "./metrics.js";

describe("simulation metrics", () => {
  it("tracks backlog, planner breaches, lane quantiles, and snapshot diagnostics", () => {
    const metrics = createSimulationMetrics();
    metrics.setSimEventLoopMaxMs(18);
    metrics.observeSimEventLoopDelayMs(6);
    metrics.observeSimEventLoopDelayMs(9);
    metrics.observeSimTickDurationMs("ai", 4);
    metrics.observeSimTickDurationMs("ai", 8);
    metrics.observeSimTickDurationMs("system", 11);
    metrics.observeSimPreparePlayerLatencyMs("prepare", 23);
    metrics.observeSimPreparePlayerLatencyMs("prepare", 41);
    metrics.observeSimPreparePlayerLatencyMs("spawn", 19);
    metrics.setSimHumanInteractiveBacklogMs(240);
    metrics.setSimAiAutopilotState({ enabled: true, playerCount: 20 });
    metrics.setSimCheckpointRssMb(321.5);
    metrics.setSimCpuPercent(37.2);
    metrics.setSimHeapUsageMb({ heapUsedMb: 82, heapTotalMb: 140 });
    metrics.observeSimGcPauseMs(3);
    metrics.observeSimGcPauseMs(12);
    metrics.incrementSimAiPlannerBreaches();
    metrics.observeSimAiCommand("SETTLE", "ai-4");
    metrics.observeSimAiCommand("EXPAND", "ai-2");
    metrics.observeSimAiCommand("BUILD_ECONOMIC_STRUCTURE", "ai-9");
    metrics.observeSimAiCommandRejected("BUILD_ECONOMIC_STRUCTURE", "BUILD_INVALID");
    metrics.observeSimAiCommandRejected("BUILD_ECONOMIC_STRUCTURE", "BUILD_INVALID");
    metrics.observeSimAiCommandRejected("ATTACK", "INSUFFICIENT_GOLD");
    metrics.observeSimAiPreplan("defer_unaffordable_progression", "ai-4");
    metrics.observeSimAiPreplan("choose_domain", "ai-9");
    metrics.observeSimAiPreplanProgress("tech_and_domain_unaffordable", "ai-4");
    metrics.observeSimAiPreplanProgress("domain_affordable", "ai-9");
    metrics.observeSimAiNoop("no_frontier_targets", "ai-4");
    metrics.observeSimAiNoop("insufficient_manpower_for_attack", "ai-2");
    metrics.observeSimAiNoop("planner_error", "ai-9");
    metrics.observeSimAiNoFrontierDetail("source=worker:ai-4:owned=12:owned_frontier=3:frontier=0:hot=0:strategic=0:origins=3:dock_origins=0:scope_keys=24:scope_tiles=22:settle=0:enemy=0:enemy_player=0:barbarian=0:neutral=0:econ=0:scout=0:scaffold=0:waste=2:preplan=tech_unaffordable");
    metrics.observeSimCommandAcceptLatencyMs("human_interactive", 8);
    metrics.observeSimCommandAcceptLatencyMs("human_interactive", 12);
    metrics.observeSimCommandAcceptLatencyMs("human_interactive", 20);
    metrics.observeSimCommandAcceptLatencyMs("ai", 1);
    metrics.observeSimCommandAcceptLatencyMs("system", 2);
    metrics.observeSimEventStoreWriteMs(3);
    metrics.observeSimEventStoreWriteMs(7);
    metrics.observeSimEventStoreWriteMs(11);
    metrics.observeSimAiPlannerPhaseMs("planner_total", 13);
    metrics.observeSimAiPlannerPhaseMs("request_plan_round_trip", 21);
    metrics.observeSimMainThreadTaskMs("town_network_rebuild", 396);
    metrics.observeSimMainThreadTaskMs("tile_yield_economy_context_rebuild", 243);
    // The 60s manpower-full tick ran untracked while prod stalled 4.3s every minute (bug report e9325a27).
    metrics.observeSimMainThreadTaskMs("tick_manpower_full_alerts", 4318);
    metrics.observeSimMainThreadTaskMs("some_future_phase_not_yet_tracked", 999);
    metrics.observeSimRuntimeDrain({
      durationMs: 31,
      processedJobs: 1,
      processedByLane: { human_interactive: 0, human_noninteractive: 0, system: 0, ai: 1 }
    });
    metrics.observeSimRuntimeApply({
      lane: "ai",
      commandType: "EXPAND",
      durationMs: 17
    });
    metrics.setSimSnapshotCache({ entries: 3, bytes: 4096 });
    metrics.observeSimSnapshotBuild({
      trigger: "gateway_auth_bootstrap",
      playerId: "player-1",
      fullVisibility: 0,
      seasonEnded: 0,
      tileCount: 256,
      snapshotJsonBytes: 2048,
      tilesJsonBytes: 1536,
      worldStatusJsonBytes: 128,
      cacheEntries: 3,
      cacheBytes: 4096,
      rssMb: 512,
      heapUsedMb: 128
    });
    metrics.observeSimSnapshotBuild({
      trigger: "gateway_fog_refresh",
      playerId: "player-1",
      fullVisibility: 1,
      seasonEnded: 0,
      tileCount: 512,
      snapshotJsonBytes: 4096,
      tilesJsonBytes: 3584,
      worldStatusJsonBytes: 192,
      cacheEntries: 3,
      cacheBytes: 4096,
      rssMb: 520,
      heapUsedMb: 132
    });

    const sample = metrics.snapshot();
    expect(sample.simEventLoopMaxMs).toBe(18);
    expect(sample.simEventLoopDelayMs.p95).toBe(9);
    expect(sample.simTickDurationMs.ai.p50).toBe(4);
    expect(sample.simTickDurationMs.system.p95).toBe(11);
    expect(sample.simPreparePlayerLatencyMs.prepare.p95).toBe(41);
    expect(sample.simPreparePlayerLatencyMs.spawn.p95).toBe(19);
    expect(sample.simHumanInteractiveBacklogMs).toBe(240);
    expect(sample.simAiAutopilotEnabled).toBe(1);
    expect(sample.simAiAutopilotPlayerCount).toBe(20);
    expect(sample.simAiPlannerBreaches).toBe(1);
    expect(sample.simAiCommandTotalByType.SETTLE).toBe(1);
    expect(sample.simAiCommandTotalByType.EXPAND).toBe(1);
    expect(sample.simAiCommandTotalByType.BUILD_ECONOMIC_STRUCTURE).toBe(1);
    expect(sample.simAiCommandRejectedTotalByType.BUILD_ECONOMIC_STRUCTURE).toBe(2);
    expect(sample.simAiCommandRejectedTotalByType.ATTACK).toBe(1);
    expect(sample.simAiCommandRejectedCodeTotal.BUILD_INVALID).toBe(2);
    expect(sample.simAiCommandRejectedCodeTotal.INSUFFICIENT_GOLD).toBe(1);
    expect(sample.simAiCommandRecent).toContain("ai-4:SETTLE");
    expect(sample.simAiCommandRecent).toContain("ai-9:BUILD_ECONOMIC_STRUCTURE");
    expect(sample.simAiPreplanTotalByReason.defer_unaffordable_progression).toBe(1);
    expect(sample.simAiPreplanTotalByReason.choose_domain).toBe(1);
    expect(sample.simAiPreplanRecent).toContain("ai-4:defer_unaffordable_progression");
    expect(sample.simAiPreplanRecent).toContain("ai-9:choose_domain");
    expect(sample.simAiPreplanProgressTotalByState.tech_and_domain_unaffordable).toBe(1);
    expect(sample.simAiPreplanProgressTotalByState.domain_affordable).toBe(1);
    expect(sample.simAiPreplanProgressRecent).toContain("ai-4:tech_and_domain_unaffordable");
    expect(sample.simAiNoopTotalByReason.no_frontier_targets).toBe(1);
    expect(sample.simAiNoopTotalByReason.insufficient_manpower_for_attack).toBe(1);
    expect(sample.simAiNoopTotalByReason.planner_error).toBe(1);
    expect(sample.simAiNoopRecent).toContain("ai-4:no_frontier_targets");
    expect(sample.simAiNoopRecent).toContain("ai-9:planner_error");
    expect(sample.simAiNoFrontierRecent).toContain("source=worker:ai-4:owned=12:owned_frontier=3:frontier=0:hot=0:strategic=0:origins=3:dock_origins=0:scope_keys=24:scope_tiles=22:settle=0:enemy=0:enemy_player=0:barbarian=0:neutral=0:econ=0:scout=0:scaffold=0:waste=2:preplan=tech_unaffordable");
    expect(sample.simCheckpointRssMb).toBe(321.5);
    expect(sample.simCpuPercent).toBe(37.2);
    expect(sample.simHeapUsedMb).toBe(82);
    expect(sample.simHeapTotalMb).toBe(140);
    expect(sample.simGcPauseMs.p95).toBe(12);
    expect(sample.simCommandAcceptLatencyMsByLane.human_interactive.p50).toBe(12);
    expect(sample.simEventStoreWriteMs.p95).toBe(11);
    expect(sample.simAiPlannerPhaseMs.planner_total.p95).toBe(13);
    expect(sample.simAiPlannerPhaseMs.request_plan_round_trip.p95).toBe(21);
    expect(sample.simMainThreadTaskMs.town_network_rebuild.p95).toBe(396);
    expect(sample.simMainThreadTaskMs.tile_yield_economy_context_rebuild.p95).toBe(243);
    // An untracked phase name must not throw and must not appear in the snapshot.
    expect(Object.keys(sample.simMainThreadTaskMs)).not.toContain("some_future_phase_not_yet_tracked");
    expect(sample.simRuntimeDrainMs.p95).toBe(31);
    expect(sample.simRuntimeDrainMsByLane.ai.p95).toBe(31);
    expect(sample.simRuntimeApplyMsByCommandType.EXPAND?.p95).toBe(17);
    expect(metrics.currentAcceptLatencyP95Ms()).toBe(20);
    expect(sample.simSnapshotTileCount.p95).toBe(512);
    expect(sample.simSnapshotJsonBytes.p95).toBe(4096);
    expect(sample.simSnapshotTilesJsonBytes.p95).toBe(3584);
    expect(sample.simSnapshotCacheEntries).toBe(3);
    expect(sample.simSnapshotCacheBytes).toBe(4096);
    expect(sample.simSnapshotRecent.at(-1)?.trigger).toBe("gateway_fog_refresh");

    // New AI time-budget-cap metrics
    metrics.incrementSimAiTickThrottled("adaptive");
    metrics.incrementSimAiTickThrottled("adaptive");
    metrics.incrementSimAiTickThrottled("budget");
    metrics.incrementSimAiTickThrottled("loop_lag");

    metrics.setSimAiCurrentTickIntervalMs(400);
    metrics.setSimAiBudgetUsedMs(150);

    const budgetSample = metrics.snapshot();
    expect(budgetSample.simAiTickThrottledTotal.adaptive).toBe(2);
    expect(budgetSample.simAiTickThrottledTotal.budget).toBe(1);
    expect(budgetSample.simAiTickThrottledTotal.loop_lag).toBe(1);
    expect(budgetSample.simAiCurrentTickIntervalMs).toBe(400);
    expect(budgetSample.simAiBudgetUsedMs).toBe(150);

    const budgetExposition = metrics.renderPrometheus();
    expect(budgetExposition).toContain('sim_ai_tick_throttled_total{reason="adaptive"} 2');
    expect(budgetExposition).toContain('sim_ai_tick_throttled_total{reason="budget"} 1');
    expect(budgetExposition).toContain('sim_ai_tick_throttled_total{reason="loop_lag"} 1');
    expect(budgetExposition).toContain("sim_ai_current_tick_interval_ms 400");
    expect(budgetExposition).toContain("sim_ai_budget_used_ms 150");

    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain("sim_event_loop_max_ms 18");
    expect(exposition).toContain('sim_event_loop_delay_ms{quantile="p95"}');
    expect(exposition).toContain('sim_tick_duration_ms{source="ai",quantile="p95"}');
    expect(exposition).toContain('sim_prepare_player_latency_ms{source="prepare",quantile="p95"}');
    expect(exposition).toContain("sim_ai_autopilot_enabled 1");
    expect(exposition).toContain("sim_ai_autopilot_player_count 20");
    expect(exposition).toContain("sim_cpu_percent 37.200");
    expect(exposition).toContain('sim_gc_pause_ms{quantile="p95"}');
    expect(exposition).toContain('sim_command_accept_latency_ms{lane="human_interactive",quantile="p95"}');
    expect(exposition).toContain('sim_ai_planner_phase_ms{phase="request_plan_round_trip",quantile="p95"} 21');
    expect(exposition).toContain('sim_main_thread_task_ms{phase="town_network_rebuild",quantile="p95"} 396');
    expect(exposition).toContain('sim_main_thread_task_ms{phase="tile_yield_economy_context_rebuild",quantile="p95"} 243');
    expect(exposition).toContain('sim_main_thread_task_ms{phase="tick_manpower_full_alerts",quantile="p95"} 4318');
    expect(exposition).toContain('sim_runtime_drain_ms{quantile="p95"} 31');
    expect(exposition).toContain('sim_runtime_drain_ms_by_lane{lane="ai",quantile="p95"} 31');
    expect(exposition).toContain('sim_runtime_apply_ms_by_command{type="EXPAND",quantile="p95"} 17');
    expect(exposition).toContain('sim_ai_command_total{type="SETTLE"} 1');
    expect(exposition).toContain('sim_ai_command_total{type="BUILD_ECONOMIC_STRUCTURE"} 1');
    expect(exposition).toContain('sim_ai_command_rejected_total{type="BUILD_ECONOMIC_STRUCTURE"} 2');
    expect(exposition).toContain('sim_ai_command_rejected_code_total{code="BUILD_INVALID"} 2');
    expect(exposition).toContain('sim_ai_command_rejected_code_total{code="INSUFFICIENT_GOLD"} 1');
    expect(exposition).toContain('sim_ai_preplan_total{reason="defer_unaffordable_progression"} 1');
    expect(exposition).toContain('sim_ai_preplan_progress_total{state="tech_and_domain_unaffordable"} 1');
    expect(exposition).toContain('sim_ai_noop_total{reason="no_frontier_targets"} 1');
    expect(exposition).toContain('sim_ai_noop_total{reason="planner_error"} 1');
    expect(exposition).toContain('sim_snapshot_json_bytes{quantile="p95"}');
    expect(exposition).toContain("sim_snapshot_cache_bytes 4096");
  });

  it("exposes background-lane queue backlog gauges and the command-apply-tracker eviction counter", () => {
    const metrics = createSimulationMetrics();
    metrics.setSimBackgroundQueueBacklogMs({ ai: 1_200, system: 340, humanNoninteractive: 15 });
    metrics.setSimCommandApplyTrackEvictedTotal(2);

    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain("sim_ai_queue_backlog_ms 1200");
    expect(exposition).toContain("sim_system_queue_backlog_ms 340");
    expect(exposition).toContain("sim_human_noninteractive_queue_backlog_ms 15");
    expect(exposition).toContain("sim_command_apply_track_evicted_total 2");
  });

  it("exports bounded activity-log cardinality and personal-impact cap hits", () => {
    const metrics = createSimulationMetrics();
    metrics.setSimActivityLogStats({ territoryFlipEntries: 12, combatManpowerEntries: 8, personalImpactEntries: 3, personalImpactCapHits: 2, militaryBuildEntries: 5, militaryBuildCapHits: 1 });
    const sample = metrics.snapshot();
    expect(sample.simTerritoryFlipLogEntries).toBe(12);
    expect(sample.simCombatManpowerLogEntries).toBe(8);
    expect(sample.simPersonalImpactLogEntries).toBe(3);
    expect(sample.simPersonalImpactLogCapHitsTotal).toBe(2);
    expect(metrics.renderPrometheus()).toContain("sim_personal_impact_log_cap_hits_total 2");
    expect(metrics.renderPrometheus()).toContain("sim_military_build_log_entries 5");
    expect(metrics.renderPrometheus()).toContain("sim_military_build_log_cap_hits_total 1");
  });

  it("exposes replay-cache gauges and counters", () => {
    const metrics = createSimulationMetrics();
    metrics.setReplayCacheStats({ recordedCommandHistorySize: 42, recordedHistoryEvicted: 3, serverEventsSkipped: 1000 });
    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain("sim_replay_recorded_command_history 42");
    expect(exposition).toContain("sim_replay_history_evicted_total 3");
    expect(exposition).toContain("sim_replay_server_events_skipped_total 1000");
  });

  it("tracks utility AI action class totals and emits prometheus lines", () => {
    const metrics = createSimulationMetrics();

    metrics.observeSimAiUtilityDecision("EXPAND", "ai-1");
    metrics.observeSimAiUtilityDecision("EXPAND", "ai-2");
    metrics.observeSimAiUtilityDecision("ATTACK", "ai-1");
    metrics.observeSimAiUtilityDecision("WAIT", "ai-3");

    const exposition = metrics.renderPrometheus();

    // Observed classes
    expect(exposition).toContain('sim_ai_action_class_total{class="EXPAND"} 2');
    expect(exposition).toContain('sim_ai_action_class_total{class="ATTACK"} 1');
    expect(exposition).toContain('sim_ai_action_class_total{class="WAIT"} 1');

    // Unobserved classes must still appear (zero counts allow alert rules to reference them)
    expect(exposition).toContain('sim_ai_action_class_total{class="BUILD_ECONOMY"} 0');
    expect(exposition).toContain('sim_ai_action_class_total{class="BUILD_DEFENSE"} 0');
    expect(exposition).toContain('sim_ai_action_class_total{class="MUSTER"} 0');
    expect(exposition).toContain('sim_ai_action_class_total{class="CHOOSE_TECH"} 0');
  });

  it("still exposes the experiment-mode skip counters after extraction into metrics-experiment-counters.ts", () => {
    // Regression: these four counters (dry-run/command-cap/expand-disabled/
    // build-disabled skips) were moved out of metrics.ts's own closure state
    // into a separate module to make room under the 500-line file cap.
    // The public method names and snapshot/exposition field names must stay
    // identical — this pins that the extraction didn't silently drop wiring.
    const metrics = createSimulationMetrics();
    metrics.incrementSimAiDryRunSkipped();
    metrics.incrementSimAiCommandCapSkipped();
    metrics.incrementSimAiCommandCapSkipped();
    metrics.incrementSimAiExpandDisabled();
    metrics.incrementSimAiBuildDisabled();

    const sample = metrics.snapshot();
    expect(sample.simAiDryRunSkippedTotal).toBe(1);
    expect(sample.simAiCommandCapSkippedTotal).toBe(2);
    expect(sample.simAiExpandDisabledTotal).toBe(1);
    expect(sample.simAiBuildDisabledTotal).toBe(1);

    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain("sim_ai_dry_run_skipped_total 1");
    expect(exposition).toContain("sim_ai_command_cap_skipped_total 2");
    expect(exposition).toContain("sim_ai_expand_disabled_total 1");
    expect(exposition).toContain("sim_ai_build_disabled_total 1");
  });

  it("exposes per-AI-player gold, gold-capacity, tile-count gauges and an EXPAND-only command counter", () => {
    // Growth/spend visibility: previously the only way to check whether AI
    // players were expanding or spending gold was manually diffing
    // /admin/debug/ai snapshots by hand (see staging investigation — this was
    // wrong once already, misreading a stale diagnostics ring-buffer window
    // as "AI stalled" when it wasn't). These gauges/counter make growth speed
    // and gold-capacity headroom directly queryable via Prometheus.
    const metrics = createSimulationMetrics();
    metrics.setSimAiPlayerState("ai-1", { gold: 27_856, goldCapacity: 15_480, settledTiles: 92, ownedTiles: 513, manpower: 0, manpowerCap: 0, manpowerRegenPerMinute: 0, musterFlags: 0, musterStagedManpower: 0, musterFlagCapacity: 0 });
    metrics.setSimAiPlayerState("ai-2", { gold: 2_921, goldCapacity: 7_200, settledTiles: 271, ownedTiles: 501, manpower: 0, manpowerCap: 0, manpowerRegenPerMinute: 0, musterFlags: 0, musterStagedManpower: 0, musterFlagCapacity: 0 });
    // A later call for the same player replaces, not accumulates — this is a gauge, not a counter.
    metrics.setSimAiPlayerState("ai-1", { gold: 27_900, goldCapacity: 15_480, settledTiles: 92, ownedTiles: 514, manpower: 0, manpowerCap: 0, manpowerRegenPerMinute: 0, musterFlags: 0, musterStagedManpower: 0, musterFlagCapacity: 0 });
    metrics.incrementSimAiExpand("ai-1");
    metrics.incrementSimAiExpand("ai-1");
    metrics.incrementSimAiExpand("ai-2");

    const sample = metrics.snapshot();
    expect(sample.simAiPlayerGoldGauge["ai-1"]).toBe(27_900);
    expect(sample.simAiPlayerGoldGauge["ai-2"]).toBe(2_921);
    expect(sample.simAiPlayerGoldCapacityGauge["ai-1"]).toBe(15_480);
    expect(sample.simAiPlayerSettledTilesGauge["ai-1"]).toBe(92);
    expect(sample.simAiPlayerOwnedTilesGauge["ai-1"]).toBe(514);
    expect(sample.simAiExpandTotalByPlayer["ai-1"]).toBe(2);
    expect(sample.simAiExpandTotalByPlayer["ai-2"]).toBe(1);

    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain('sim_ai_player_gold{player_id="ai-1"} 27900');
    expect(exposition).toContain('sim_ai_player_gold_capacity{player_id="ai-1"} 15480');
    expect(exposition).toContain('sim_ai_player_settled_tiles{player_id="ai-1"} 92');
    expect(exposition).toContain('sim_ai_player_owned_tiles{player_id="ai-1"} 514');
    expect(exposition).toContain('sim_ai_expand_total{player_id="ai-1"} 2');
    expect(exposition).toContain('sim_ai_expand_total{player_id="ai-2"} 1');
  });

  it("exposes per-AI-player manpower and muster-flag gauges (is a flag holding the pool near zero?)", () => {
    const metrics = createSimulationMetrics();
    metrics.setSimAiPlayerState("ai-2", {
      gold: 56, goldCapacity: 5_760, settledTiles: 64, ownedTiles: 913,
      manpower: 0.14, manpowerCap: 1_500, manpowerRegenPerMinute: 0.9,
      musterFlags: 1, musterStagedManpower: 120, musterFlagCapacity: 150
    });

    const exposition = metrics.renderPrometheus();
    expect(exposition).toContain('sim_ai_player_manpower{player_id="ai-2"} 0.14');
    expect(exposition).toContain('sim_ai_player_manpower_cap{player_id="ai-2"} 1500');
    expect(exposition).toContain('sim_ai_player_manpower_regen_per_minute{player_id="ai-2"} 0.9');
    expect(exposition).toContain('sim_ai_player_muster_flags{player_id="ai-2"} 1');
    expect(exposition).toContain('sim_ai_player_muster_staged_manpower{player_id="ai-2"} 120');
    expect(exposition).toContain('sim_ai_player_muster_flag_capacity{player_id="ai-2"} 150');
  });
});
