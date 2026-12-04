import { createViewportDetailLoader } from "../viewport-detail/viewport-detail.js";
import { createRevealMapStreamer } from "../reveal-map-stream/reveal-map-stream.js";
import { createRevealMapRequestHandler } from "../reveal-map-request/reveal-map-request.js";
import { createCommandDiagnosticJournal } from "../player-sync-diagnostics/command-diagnostic-journal.js";
import { groupAttackTraces } from "./group-attack-traces.js";
import { createAllianceSimulationSync } from "../alliance-simulation-sync/alliance-simulation-sync.js";
import { humanColorsForAiSeeding, seedAiColors, storedAiColors } from "./seed-ai-colors.js";
import { PerformanceObserver } from "node:perf_hooks";

import websocket from "@fastify/websocket";
import Fastify from "fastify";
import { autoSettlePrefsCommandPayload, COMMAND_RATE_LIMIT_CAPACITY, COMMAND_RATE_LIMIT_REFILL_PER_SECOND, isChosenTrickleResource } from "@border-empires/shared";
import { ClientMessageSchema, upgradeLegacyStructureNames } from "@border-empires/shared";
import type { DurableCommandType } from "@border-empires/client-protocol";
import { preSerializeBroadcast, sendJsonToSocket } from "../broadcast-payload/broadcast-payload.js";
import { sendCombatResolvedPayload } from "../combat-resolved-payloads/combat-resolved-payloads.js";
import { createGatewayStringifier } from "../gateway-stringifier/gateway-stringifier.js";
import { dispatchAfcOrRevealCommand } from "./gateway-afc-and-reveal-command.js";
import { dispatchEconomicBuildOrRefineryCommand } from "./gateway-refinery-command.js";
import { createLoginPhaseNotifier } from "../login-phase-notifier/login-phase-notifier.js";
import { createSlowLoginAlerter } from "../slow-login-alert/slow-login-alert.js";
import { createSlackAlerter, type SlackAlerter, type BugReportInput } from "../slack-alerts/slack-alerts.js";
import { initialSocialNameForSeedPlayer, socialRegistrationNameFor } from "../auth-identity/auth-identity.js";
import { allowAccountSession, createAuthResolvers } from "./create-auth-resolvers.js";
import { reconcileGatewayAuthBinding, type ResolvedGatewayAuthBinding } from "../gateway-auth-binding-resolution/gateway-auth-binding-resolution.js";
import { createGatewayAuthBindingStore } from "../auth-binding-store-factory.js";
import { createGatewayCommandStore } from "../command-store-factory/command-store-factory.js";
import { createEmailAlertService } from "../email-alerts/email-alerts.js";
import { handleAttackAlertLikePlayerMessage, isAttackAlertLikeMessage } from "../aether-purge-alert-relay/aether-purge-alert-relay.js";
import { submitDurableCommand, submitFrontierCommand, type GatewaySocketSession } from "../frontier-submit/frontier-submit.js";
import { CommandRateLimiter, rejectIfCommandRateLimited } from "../command-rate-limiter/command-rate-limiter.js";
import { registerGatewayHttpRoutes } from "../http-routes/http-routes.js";
import { buildServerStartingErrorPayload, createSimBacklogStatusPoller } from "../sim-backlog-status/sim-backlog-status.js";
import { createGatewayMetrics } from "../metrics/metrics.js";
import { createGatewayActivityCalibrationStore } from "../activity-calibration-store/activity-calibration-store-factory.js";
import { applyInitColorFields } from "../player-color-allocation/init-color-fields.js";
import { createPlayerSubscriptions } from "../player-subscriptions/player-subscriptions.js";
import { createPlayerProfileOverrides } from "../player-profile-overrides.js";
import { createGatewayPlayerProfileStore } from "../player-profile-store-factory/player-profile-store-factory.js";
import { createPlayerGrowthBaselineStore } from "../player-growth-baseline-store-factory/player-growth-baseline-store-factory.js";
import { createPlayerFunnelStore } from "../player-funnel-store-factory/player-funnel-store-factory.js";
import { createPlayerFunnelTracker } from "../player-funnel-tracker/player-funnel-tracker.js";
import { intakeSimulationEvent } from "../simulation-event-intake/simulation-event-intake.js";
import { reserveRallyLinkForAuth } from "../rally-link-auth.js";
import { rallyAnchorFromTiles } from "../rally-link-anchor.js";
import { createGatewayJoinStores } from "../gateway-join-stores/gateway-join-stores.js";
import type { RallyAnchor } from "../rally-link-store/rally-link-store.js";
import { createGalaxyPlanetStore } from "../galaxy-planet-store-factory/galaxy-planet-store-factory.js";
import { wireGalaxyEconomy } from "../galaxy-economy-wiring/galaxy-economy-wiring.js"; import { wireGalaxySenate } from "../galaxy-senate-wiring/galaxy-senate-wiring.js"; import { createGalaxySenateStore } from "../galaxy-senate-store-factory/galaxy-senate-store-factory.js";
import { createGalaxyDefenseCampaignStore } from "../galaxy-defense-campaign-store-factory/galaxy-defense-campaign-store-factory.js"; import { wireGalaxyFleets } from "../galaxy-fleet-wiring/galaxy-fleet-wiring.js"; import { createGalaxyBattleLogStore } from "../galaxy-battle-log-store-factory/galaxy-battle-log-store-factory.js"; import { createGalaxyExplorationStore } from "../galaxy-exploration-store-factory/galaxy-exploration-store-factory.js"; import { wireGalaxyDuke } from "../galaxy-duke-wiring/galaxy-duke-wiring.js";
import { createSovereignSiegeEngineStrikeGatewayIntegration } from "../sovereign-siege-engine-strike-broadcast/sovereign-siege-engine-strike-broadcast.js";
import { startNextContestTimer } from "../next-contest/next-contest.js"; import { createGatewayNextContest } from "../next-contest/gateway-next-contest.js"; import { handleStartNewSeasonMessage } from "../season-start-vote/handle-start-new-season-message.js"; import { createSeasonLobbyGatewayIntegration } from "../season-lobby-roster/season-lobby-gateway-integration.js"; import type { SeasonLobbyUpdatePayload } from "../season-lobby-broadcast/season-lobby-broadcast.js"; import { handlePrepareResultSeasonPending } from "./handle-prepare-result-season-pending.js";
import { notifySeasonStarted as notifySeasonStartedImpl } from "../season-start-notify/season-start-notify.js";
import { relaySimulationBroadcastEvent } from "../broadcast-event-relay/broadcast-event-relay.js";
import { createGameplayEmailAlertSender } from "../gameplay-email-alert/gameplay-email-alert.js";
import { handlePlayerRespawned } from "../player-respawned-email/player-respawned-email.js";
import { sweepExpiredCacheEntries } from "./sweep-expired-cache-entries.js";
import { createProfileCache } from "./profile-cache.js";
import { createAccountCosmeticsGatewayIntegration } from "../account-cosmetics/account-cosmetics-gateway-integration.js";
import { buildGatewayHttpRoutesDeps } from "./build-http-routes-deps.js";
import { startDatabaseKeepAlive } from "./database-keepalive.js";
import { startRecurringTask } from "./recurring-task.js";
import { startSlackAlertLatencyPoll } from "./slack-alert-latency-poll.js";
import { seedBootstrapSnapshotWithDiagnostics } from "./seed-bootstrap-snapshot.js";
import { computeLiveSubscribeMessage, createFinalizeStageTracker, sendInitPayload } from "./login-progress-stages.js";
import { claimAuthSlot, releaseAuthSlot, createSeededPlayerTracker } from "./duplicate-auth-guard.js";
import { TimeoutError, withTimeout } from "../promise-timeout.js";
import { createEphemeralSimCommands } from "../ephemeral-sim-commands/ephemeral-sim-commands.js";
import { createTruceSimulationSync } from "../truce-simulation-sync/truce-simulation-sync.js";
import { provisionGuestProfile } from "../guest-profile/guest-profile.js"; import { wireHostedGalaxyCredit } from "../hosted-galaxy-credit/wire-hosted-galaxy-credit.js";
import { buildTakenColorSet as buildTakenColorSetFrom, createContestPlayerIdsSource } from "../player-color-allocation/build-taken-color-set.js";
import { buildTakenNameSet as buildTakenNameSetFrom, createSerialLock, providerDisplayName, suggestDefaultDisplayName } from "../display-name-uniqueness/display-name-uniqueness.js";
import {
  createSimSubmitHealthState,
  recordSubmitSuccess,
  shouldMarkUnavailableOnSubmitError
} from "./sim-submit-health.js";
import { retryStartup } from "../startup-retry.js";
import { resolveInitialState } from "../initial-state/initial-state.js";
import { createFullVisibilityReplacementPayloadCache } from "../full-visibility-replacement-payload-cache/full-visibility-replacement-payload-cache.js";
import { createRevealMapChunkCache, type RevealMapPayloadSet } from "../reveal-map-chunk-cache/reveal-map-chunk-cache.js";
import { buildInitMessage, INIT_RECOVERY_TIMEOUT_MS } from "../reconnect-recovery/reconnect-recovery.js"; import { handleJoinSeasonMessage } from "./handle-join-season-message.js"; import { joinSeasonReservationDeps } from "../season-full-rejection/reserve-next-contest-place.js"; import { handleSetTileColorMessage } from "./handle-set-tile-color-message.js"; import { handleSetHintStateMessage } from "./handle-set-hint-state-message.js"; import { applyInitProfileFields } from "./init-profile-fields.js"; import { handleSetProfileMessage } from "./handle-set-profile-message.js"; import { handleSetEmailNotificationPrefsMessage } from "./handle-set-email-notification-prefs-message.js"; import { handleRequestPersonalActivityMessage, handleAcknowledgeActivitySeenMessage } from "./handle-activity-timeline-messages.js"; import { handleRequestWorldPulseMessage } from "./handle-world-pulse-message.js"; import { createWorldPulseActivitySource } from "../activity-api/world-pulse-activity-source.js";
import { createSimulationClient, type SimulationClientEvent } from "../sim-client/sim-client.js";
import { selectSocketsForEvent, selectSocketsForTileDeltaBatchByPlayer } from "../socket-routing/socket-routing.js";
import { createGatewaySocialStore } from "../social-store-factory.js";
import { buildAiDiplomacyMemoryPersistence, buildGatewaySocialState } from "./build-social-state-sink.js";
import { applyTileDeltasToSnapshot } from "../subscription-snapshot-sync/subscription-snapshot-sync.js";
import { mergeTileDetailIntoSnapshot } from "../tile-detail-merge/tile-detail-merge.js";
import { supportedClientMessageTypes } from "../supported-client-messages/supported-client-messages.js";
import { migratedDurableCommandTypes } from "../migrated-command-types/migrated-command-types.js";
import { devQueueWaypointCommandPayload, isDevQueueWaypointMessageType } from "../dev-queue-waypoint-message/dev-queue-waypoint-message.js"; import { setMusterCommandPayload, upgradeMusterCapCommandPayload } from "../set-muster-command-payload/set-muster-command-payload.js";
import { createRequestTracer } from "../request-tracer.js";
import { buildPendingInputToStateEvents, sweepStalePendingInputToState } from "../pending-input-to-state-events.js";
import { pushAuthoritativeTileDetail } from "../tile-detail-push/tile-detail-push.js";
import { selfHealTargetFromRejection } from "../tile-detail-self-heal/tile-detail-self-heal.js";
import { hydrateAndRecoverPlayerMessage } from "../live-world-status-recovery.js";
import { hydrateCurrentSeasonSummaryDisplayNames } from "../hq-summary-hydration/hq-summary-hydration.js";
import { loadLegacySnapshotBootstrap } from "../../../simulation/src/legacy-snapshot-bootstrap/legacy-snapshot-bootstrap.js";
import { createSeedPlayers } from "../../../simulation/src/seed-state/seed-state.js";
import { buildAttackPreviewResponse } from "../attack-preview/attack-preview.js";
import { buildDiplomacySocketHandler } from "./build-diplomacy-socket-handler.js";
import { DIPLOMACY_SETTLEMENT_COMMAND_PREFIX } from "../diplomacy-settlement/diplomacy-settlement.js";
import { createLoginQueue } from "../login-queue/login-queue.js";
import { admitBootstrap } from "../login-queue/bootstrap-admission.js"; import { seasonFullErrorPayload } from "../season-full-rejection/season-full-rejection.js"; import { seasonPendingErrorPayload } from "../season-full-rejection/season-pending-rejection.js"; import { startPendingSeasonNotifyTimer } from "../season-start-notify/pending-season-notify-timer.js";
import { createWebSocketHeartbeat } from "./websocket-heartbeat.js"; import { resolveDukeAuthUidsBestEffort } from "../galaxy-holdings/galaxy-holdings.js";
import type { RealtimeGatewayAppOptions } from "./realtime-gateway-app-options.js";

import { applyPlayerMessageToSnapshot, jsonByteSize, measurePlayerSubscriptionSnapshot, summarizePlayerSubscriptionSnapshotCache, type PlayerSubscriptionSnapshot, type PlayerSubscriptionSnapshotCacheSummary } from "@border-empires/sim-protocol";

import type { SocketSession } from "./gateway-app-socket-session.js";


const sendJson = (socket: import("ws").WebSocket, payload: unknown): void => {
  sendJsonToSocket(socket, payload);
};

const loginPhase = createLoginPhaseNotifier(sendJson);

import { clearFogDisabledForRestore, createFogIntentTracker } from "../fog-live-refresh/fog-live-refresh.js";
import { sleep, canToggleFogForEmail, seasonalDefaultAiPlayerIds } from "./gateway-app-helpers.js";
import { createSimulationRpcRetry, resolveSimulationRpcRetryConfig } from "../simulation-rpc-retry/simulation-rpc-retry.js";
import { createPlayerMessageReplay, isReplayedPlayerMessage } from "../player-message-replay/player-message-replay.js";
import {
  jsonSafeTileDeltaBatch,
  optionalCommandMetadata,
  readPayloadType,
  readPayloadCommandId,
  readPayloadTarget,
  hydrateVisibleLeaderboardProfileOverrides
} from "../gateway-bootstrap-helpers/gateway-bootstrap-helpers.js";
// Re-exported for gateway-profile-recovery.integration.test.ts, which imports this from gateway-app.js.
export { hydrateVisibleLeaderboardProfileOverrides };

export const createRealtimeGatewayApp = async (options: RealtimeGatewayAppOptions = {}) => {
  const app = Fastify({ logger: options.logger ?? true });
  // Enable WebSocket per-message compression. The bootstrap/full-visibility init
  // payload is ~13MB of tile JSON (202,500 tiles) and highly repetitive (terrain /
  // ownership strings, coordinates) — it compresses ~10x on the wire, so this is
  // the dominant lever for login latency to remote clients (uncompressed 13MB is
  // a multi-second download regardless of how fast the server builds it).
  // Compression runs on the libuv threadpool via zlib, so it does NOT block the
  // gateway event loop. {server,client}NoContextTakeover release the per-connection
  // zlib sliding window after each message to bound memory — important because the
  // combined box runs tight on RAM after the full-visibility OOM (see #694).
  // threshold skips compressing small gameplay deltas where it isn't worth it.
  await app.register(websocket, {
    options: {
      perMessageDeflate: {
        threshold: 1024,
        serverNoContextTakeover: true,
        clientNoContextTakeover: true,
        concurrencyLimit: 10,
        zlibDeflateOptions: { level: 6 }
      }
    }
  });
  const startupStartedAt = Date.now();
  const allowNonAuthoritativeInitialState =
    options.allowNonAuthoritativeInitialState ??
    process.env.GATEWAY_ALLOW_SEED_FALLBACK !== "0";
  const simulationSeedProfile = options.simulationSeedProfile ?? "default";
  let legacySnapshotBootstrap: ReturnType<typeof loadLegacySnapshotBootstrap> | undefined;
  if (options.snapshotDir) {
    try {
      legacySnapshotBootstrap = loadLegacySnapshotBootstrap(options.snapshotDir);
    } catch (error) {
      const isMissingSnapshotFile = typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
      if (!isMissingSnapshotFile) throw error;
      app.log.warn(
        { snapshotDir: options.snapshotDir, err: error },
        "legacy snapshot bootstrap files not found; continuing without legacy bootstrap"
      );
    }
  }
  const recentGatewayEvents: Array<{ at: number; level: "info" | "warn" | "error"; event: string; payload: Record<string, unknown> }> = [];
  // Forward-declared so recordGatewayEvent can reference it before the initializer runs;
  // assigned after gatewayMetrics is created. Recorded events guard with a null check.
  let slackAlerter: SlackAlerter | undefined;
  const commandDiagnostics = createCommandDiagnosticJournal(() => ({
    eventLoopMaxMs: gatewayEventLoopWindowMaxMs,
    backlogPendingCount: simulationHealth.backlogPendingCount,
    simulationConnected: simulationHealth.connected
  }));
  const recordGatewayEvent = (level: "info" | "warn" | "error", event: string, payload: Record<string, unknown> = {}): void => {
    const entry = { at: Date.now(), level, event, payload };
    recentGatewayEvents.push(entry);
    commandDiagnostics.record(entry);
    if (recentGatewayEvents.length > 250) recentGatewayEvents.splice(0, recentGatewayEvents.length - 250);
    if (event.startsWith("gateway_fog_")) {
      const logger = level === "error" ? app.log.error.bind(app.log) : level === "warn" ? app.log.warn.bind(app.log) : app.log.info.bind(app.log);
      logger({ event, ...payload }, event);
    }
    // Slow-event Slack alert triggers
    if (slackAlerter && event === "QUEUE_PERSIST_FAILED") {
      const cutoff = Date.now() - 60_000;
      const count = recentGatewayEvents.filter(
        e => e.event === "QUEUE_PERSIST_FAILED" && e.at >= cutoff
      ).length;
      if (count >= 3) {
        slackAlerter.alertQueuePersistFailed(count, 60_000);
      }
    }
    if (slackAlerter && event === "simulation_wake_exhausted") {
      slackAlerter.alertSimulationWakeExhausted(
        (payload.attempts as number) ?? 0,
        (payload.wakeTimeoutMs as number) ?? 0
      );
    }
  };

  const simulationClient =
    options.simulationClient ?? createSimulationClient(options.simulationAddress ?? "127.0.0.1:50051");
  const simulationWakeClient =
    !options.simulationClient && options.simulationWakeAddress && options.simulationWakeAddress !== options.simulationAddress
      ? createSimulationClient(options.simulationWakeAddress)
      : undefined;
  const simulationSubscribeTimeoutMs = Math.max(
    1_000,
    options.simulationSubscribeTimeoutMs ?? Number(process.env.GATEWAY_SIMULATION_SUBSCRIBE_TIMEOUT_MS ?? 8_000)
  );
  const simulationPrepareTimeoutMs = Math.max(
    1_000,
    options.simulationPrepareTimeoutMs ??
      Number(process.env.GATEWAY_SIMULATION_PREPARE_TIMEOUT_MS ?? simulationSubscribeTimeoutMs)
  );
  const simulationPingTimeoutMs = Math.max(1_500, Number(process.env.GATEWAY_SIMULATION_PING_TIMEOUT_MS ?? 20_000));
  const liveProfileHydrationTimeoutMs = 150;
  const simulationSubmitTimeoutMs = Math.max(
    500,
    options.simulationSubmitTimeoutMs ??
      Number(process.env.GATEWAY_SIMULATION_SUBMIT_TIMEOUT_MS ?? Math.min(simulationPingTimeoutMs, 2_500))
  );
  const simulationWakeMaxAttempts = Math.max(1, Number(process.env.GATEWAY_SIMULATION_WAKE_MAX_ATTEMPTS ?? 12));
  const simulationWakeBaseDelayMs = Math.max(100, Number(process.env.GATEWAY_SIMULATION_WAKE_BASE_DELAY_MS ?? 500));
  const simulationWakeMaxDelayMs = Math.max(simulationWakeBaseDelayMs, Number(process.env.GATEWAY_SIMULATION_WAKE_MAX_DELAY_MS ?? 5_000));
  const simulationWakeTotalTimeoutMs = Math.max(
    simulationPingTimeoutMs,
    Number(process.env.GATEWAY_SIMULATION_WAKE_TOTAL_TIMEOUT_MS ?? 90_000)
  );
  const simulationHealthFailureThreshold = Math.max(
    1,
    Number(process.env.GATEWAY_SIMULATION_HEALTH_FAILURE_THRESHOLD ?? 3)
  );
  const simulationHealth = {
    connected: false,
    lastReadyAt: undefined as number | undefined,
    lastError: undefined as string | undefined,
    backlogPendingCount: undefined as number | undefined,
    backlogDegraded: false
  };
  const simBacklogStatusPoller = options.simMetricsUrl
    ? createSimBacklogStatusPoller({
        getSimMetrics: async () => {
          const res = await fetch(options.simMetricsUrl!, { signal: AbortSignal.timeout(3000) });
          if (!res.ok) throw new Error(`sim metrics HTTP ${res.status}`);
          return res.text();
        },
        target: simulationHealth,
        threshold: Math.max(1, Number(process.env.GATEWAY_BACKLOG_DEGRADED_THRESHOLD ?? 500))
      })
    : undefined;
  simBacklogStatusPoller?.start();
  let simulationRpcConnected = false;
  let simulationEventStreamConnected = false;
  let simulationConsecutiveHealthFailures = 0;
  const simSubmitHealth = createSimSubmitHealthState();
  let simulationHealthRefreshInFlight = false;
  const gatewayMetrics = createGatewayMetrics();
  let activityCalibrationStore: Awaited<ReturnType<typeof createGatewayActivityCalibrationStore>>;
  try {
    activityCalibrationStore = await createGatewayActivityCalibrationStore({
      ...(options.sqlitePath ? { sqlitePath: options.sqlitePath } : {}),
      ...(options.applySchema ? { applySchema: true } : {})
    });
    const restoredCalibration = await activityCalibrationStore?.load();
    if (restoredCalibration) gatewayMetrics.restoreActivityCalibrationState(restoredCalibration);
  } catch (error) {
    app.log.warn({ err: error }, "activity calibration persistence unavailable; using process-local metrics");
    activityCalibrationStore = undefined;
  }
  const slowLoginAlerter = createSlowLoginAlerter({
    ...(process.env.GATEWAY_SLOW_LOGIN_ALERT_SLACK_WEBHOOK
      ? { webhookUrl: process.env.GATEWAY_SLOW_LOGIN_ALERT_SLACK_WEBHOOK }
      : {}),
    thresholdMs: Math.max(5_000, Number(process.env.GATEWAY_SLOW_LOGIN_ALERT_THRESHOLD_MS ?? 60_000)),
    metricsSnapshot: () => gatewayMetrics.snapshot(),
    recentEvents: () => recentGatewayEvents,
    log: { error: (payload, message) => app.log.error(payload, message) },
    appLabel: process.env.GATEWAY_SLOW_LOGIN_ALERT_LABEL ?? "border-empires-combined-staging"
  });
  slackAlerter = createSlackAlerter({
    ...(process.env.GATEWAY_SLOW_LOGIN_ALERT_SLACK_WEBHOOK
      ? { webhookUrl: process.env.GATEWAY_SLOW_LOGIN_ALERT_SLACK_WEBHOOK }
      : {}),
    metricsSnapshot: () => gatewayMetrics.snapshot(),
    recentEvents: () => recentGatewayEvents,
    log: { error: (payload, message) => app.log.error(payload, message) },
    appLabel: process.env.GATEWAY_SLOW_LOGIN_ALERT_LABEL ?? "border-empires-combined-staging",
    ...(process.env.GATEWAY_BUILD_SHA ? { buildSha: process.env.GATEWAY_BUILD_SHA } : {})
  });
  const slowGatewaySubmitWarnMs = Math.max(100, Number(process.env.GATEWAY_SLOW_SUBMIT_WARN_MS ?? 1_000));
  const slowGatewayRpcWarnMs = Math.max(100, Number(process.env.GATEWAY_SLOW_RPC_WARN_MS ?? 1_000));
  const slowGatewayAuthStepWarnMs = Math.max(0, Number(process.env.GATEWAY_SLOW_AUTH_STEP_WARN_MS ?? 100));
  // Full submit->reply latency the player actually feels (gateway receipt to seeing the result event).
  const slowGatewayInputToStateWarnMs = Math.max(100, Number(process.env.GATEWAY_SLOW_INPUT_TO_STATE_WARN_MS ?? 1_000));
  const gatewayMetricsLogIntervalMs = Math.max(0, Number(process.env.GATEWAY_METRICS_LOG_INTERVAL_MS ?? 0));
  // Threshold for "single processSimulationEvent handler took too long" warning.
  // The gateway serializes all sim events through a single Promise chain
  // (simulationEventChain), so any slow handler stalls every subsequent event.
  // Set 0 to disable. Captures wait time in the chain queue separately from
  // run time so we can tell whether this event was slow or just blocked by
  // the previous one.
  const slowGatewaySimEventWarnMs = Math.max(0, Number(process.env.GATEWAY_SLOW_SIM_EVENT_WARN_MS ?? 100));
  let gatewayMetricsTimer: ReturnType<typeof setInterval> | undefined;
  let gatewayEventLoopTimer: ReturnType<typeof setInterval> | undefined;
  let gatewayEventLoopWindowMaxMs = 0;
  let expectedEventLoopTickAt = Date.now() + 100;
  let lastCpuSampleAt = Date.now();
  let lastCpuUsage = process.cpuUsage();
  let lastGatewayMetricsLogAt = 0;
  let lastActivityCalibrationPersistedAt = 0;
  let activityCalibrationPersistInFlight = false;
  const pendingGcDurationsMs: number[] = [];
  const gatewayBootstrapStringifier = createGatewayStringifier();
  const inlineBootstrapStringifyTileLimit = Math.max(
    0,
    Number(process.env.GATEWAY_INLINE_BOOTSTRAP_STRINGIFY_TILE_LIMIT ?? 512)
  );
  // Phase B bootstrap admission control. Caps concurrent full-snapshot
  // bootstraps and throttles per-player re-bootstrap so a reconnect loop
  // cannot stall the event loop. Purely additive — the happy path is unchanged.
  let bootstrapsInFlight = 0;
  const maxConcurrentBootstraps = Math.max(1, Number(process.env.GATEWAY_MAX_CONCURRENT_BOOTSTRAPS ?? 4));
  const minBootstrapIntervalMs = Math.max(0, Number(process.env.GATEWAY_MIN_BOOTSTRAP_INTERVAL_MS ?? 0));
  const lastBootstrapAtByPlayerId = new Map<string, number>();
  const maxLoginQueueSize = Math.max(0, Number(process.env.GATEWAY_MAX_LOGIN_QUEUE_SIZE ?? 50));
  const bootstrapEstimateMs = Math.max(1000, Number(process.env.GATEWAY_BOOTSTRAP_ESTIMATE_MS ?? 6000));
  const loginQueue = createLoginQueue({
    maxConcurrentBootstraps,
    bootstrapEstimateMs,
    bootstrapsInFlight: () => bootstrapsInFlight,
    sendJson
  });
  const pendingInputToStateByCommandId = new Map<string, number>();
  const recordGatewayAuthStepTiming = (
    step: string,
    durationMs: number,
    payload: Record<string, unknown> = {}
  ): void => {
    if (slowGatewayAuthStepWarnMs <= 0 || durationMs < slowGatewayAuthStepWarnMs) return;
    recordGatewayEvent("warn", "gateway_auth_step_slow", {
      step,
      durationMs,
      ...payload
    });
  };
  const controlPathEventNames = new Set([
    "gateway_auth",
    "gateway_auth_binding_override",
    "gateway_auth_binding_confirmed",
    "gateway_auth_binding_failed",
    "gateway_auth_bootstrap_ready",
    "gateway_auth_bootstrap_failed",
    "gateway_auth_subscribe_ready",
    "gateway_auth_subscribe_failed",
    "simulation_command_rejected_unavailable",
    "simulation_submit_failed",
    "simulation_event_stream_disconnected",
    "gateway_websocket_message_failed"
  ]);
  let gcObserver: PerformanceObserver | undefined;
  try {
    gcObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (Number.isFinite(entry.duration) && entry.duration >= 0) pendingGcDurationsMs.push(entry.duration);
      }
    });
    gcObserver.observe({ entryTypes: ["gc"] });
  } catch {
    gcObserver = undefined;
  }
  const sampleCpuPercent = (): number => {
    const at = Date.now();
    const elapsedMicros = Math.max(1, at - lastCpuSampleAt) * 1_000;
    const cpuUsage = process.cpuUsage(lastCpuUsage);
    lastCpuUsage = process.cpuUsage();
    lastCpuSampleAt = at;
    return ((cpuUsage.user + cpuUsage.system) / elapsedMicros) * 100;
  };
  const buildAttackDebug = () => {
    const recentEvents = [...recentGatewayEvents];
    const pendingEvents = buildPendingInputToStateEvents(pendingInputToStateByCommandId, simulationHealth);
    return {
      controlPath: recentEvents.filter((event) => controlPathEventNames.has(event.event)),
      hotPath: [...recentEvents.filter((event) => typeof event.payload.commandId === "string"), ...pendingEvents].sort(
        (left, right) => left.at - right.at
      ),
      slowOrWarn: [...recentEvents.filter((event) => event.level !== "info"), ...pendingEvents.filter((event) => event.level !== "info")].sort(
        (left, right) => left.at - right.at
      )
    };
  };
  const buildAttackTraces = () => groupAttackTraces([
    ...recentGatewayEvents, ...buildPendingInputToStateEvents(pendingInputToStateByCommandId, simulationHealth)
  ]);
  let simulationHealthTimer: ReturnType<typeof setInterval> | undefined;
  const refreshCombinedSimulationHealth = (): void => {
    simulationHealth.connected = simulationRpcConnected && simulationEventStreamConnected;
    if (simulationHealth.connected) {
      simulationHealth.lastReadyAt = Date.now();
      simulationHealth.lastError = undefined;
      simulationConsecutiveHealthFailures = 0;
    }
  };
  const markSimulationReady = (): void => {
    recordSubmitSuccess(simSubmitHealth);
    simulationRpcConnected = true;
    refreshCombinedSimulationHealth();
  };
  // Shared submit-error handler for both submit paths (social sync + player
  // submit). Routes through the tested sim-submit-health helper so a single
  // transient timeout doesn't flip the sim to "unavailable" (which surfaces
  // SERVER_STARTING to clients) — only N consecutive timeouts do, mirroring
  // the ping-failure threshold. Real channel errors flip immediately.
  const handleSubmitError = (error: unknown, ctx: { commandId: string; playerId: string }): void => {
    const decision = shouldMarkUnavailableOnSubmitError(error, simSubmitHealth, {
      threshold: simulationHealthFailureThreshold,
      hasEverBeenReady: typeof simulationHealth.lastReadyAt === "number"
    });
    if (decision.tolerated) {
      gatewayMetrics.incrementSimulationSubmitTimeoutTolerated();
      recordGatewayEvent("warn", "simulation_submit_timeout_tolerated", {
        commandId: ctx.commandId,
        playerId: ctx.playerId,
        consecutiveTimeouts: simSubmitHealth.consecutiveSubmitTimeouts,
        failureThreshold: simulationHealthFailureThreshold
      });
      return;
    }
    if (decision.markUnavailable) {
      if (error instanceof TimeoutError) {
        gatewayMetrics.incrementSimulationSubmitTimeoutFlipped();
        recordGatewayEvent("warn", "simulation_submit_timeout_flipped", {
          commandId: ctx.commandId,
          playerId: ctx.playerId,
          consecutiveTimeouts: simSubmitHealth.consecutiveSubmitTimeouts,
          failureThreshold: simulationHealthFailureThreshold
        });
      }
      markSimulationUnavailable(error);
    }
  };
  const markSimulationUnavailable = (error: unknown): void => {
    simulationRpcConnected = false;
    simulationHealth.connected = false;
    simulationHealth.lastError = error instanceof Error ? error.message : String(error);
  };
  const syncAllianceToSimulation = createAllianceSimulationSync({
    simulationClient, simulationHealth, simulationSubmitTimeoutMs,
    withTimeout, markSimulationReady, handleSubmitError, recordGatewayEvent, liegeOf: (a, b) => socialState.allianceLiege(a, b) // socialState is built below; syncs only run after
  });
  const markSimulationEventStreamConnected = (): void => {
    simulationEventStreamConnected = true;
    refreshCombinedSimulationHealth();
  };
  const markSimulationEventStreamDisconnected = (error: unknown): void => {
    simulationEventStreamConnected = false;
    simulationHealth.connected = false;
    simulationHealth.lastError = error instanceof Error ? error.message : String(error);
  };
  const refreshSimulationHealth = async (): Promise<void> => {
    if (simulationHealthRefreshInFlight) return;
    simulationHealthRefreshInFlight = true;
    // Test doubles and lightweight local adapters may omit ping; treat them as ready.
    try {
      if (typeof simulationClient.ping !== "function") {
        simulationRpcConnected = true;
        refreshCombinedSimulationHealth();
        return;
      }
      await withTimeout(simulationClient.ping(), simulationPingTimeoutMs, "simulation ping");
      markSimulationReady();
    } catch (error) {
      simulationConsecutiveHealthFailures += 1;
      if (
        simulationConsecutiveHealthFailures >= simulationHealthFailureThreshold ||
        typeof simulationHealth.lastReadyAt !== "number"
      ) {
        markSimulationUnavailable(error);
      } else {
        simulationHealth.lastError = error instanceof Error ? error.message : String(error);
      }
      recordGatewayEvent("warn", "simulation_ping_failed", {
        error: error instanceof Error ? error.message : String(error),
        consecutiveFailures: simulationConsecutiveHealthFailures,
        failureThreshold: simulationHealthFailureThreshold
      });
    } finally {
      simulationHealthRefreshInFlight = false;
    }
  };
  const ensureSimulationReadyForAuth = async (): Promise<void> => {
    await refreshSimulationHealth();
    if (simulationHealth.connected) return;
    const deadlineAt = Date.now() + simulationWakeTotalTimeoutMs;

    for (let attempt = 1; attempt <= simulationWakeMaxAttempts && Date.now() < deadlineAt; attempt += 1) {
      if (simulationWakeClient) {
        try {
          await withTimeout(simulationWakeClient.ping(), simulationPingTimeoutMs, "simulation wake ping");
        } catch {
          // Wake ping can fail while the machine is still cold-starting.
        }
      }
      await refreshSimulationHealth();
      if (simulationHealth.connected) return;
      const remainingMs = deadlineAt - Date.now();
      if (remainingMs <= 0) break;
      const backoffMs = Math.min(simulationWakeMaxDelayMs, simulationWakeBaseDelayMs * attempt);
      await sleep(Math.min(backoffMs, remainingMs));
    }

    recordGatewayEvent("warn", "simulation_wake_exhausted", {
      attempts: simulationWakeMaxAttempts,
      wakeTimeoutMs: simulationWakeTotalTimeoutMs,
      simulationConnected: simulationHealth.connected,
      simulationLastError: simulationHealth.lastError ?? ""
    });
  };
  const commandStoreFactoryOptions = {
    ...(options.sqlitePath ? { sqlitePath: options.sqlitePath } : {}),
    ...(typeof options.applySchema === "boolean" ? { applySchema: options.applySchema } : {}),
    onSqliteBusyRetry: () => gatewayMetrics.incrementGatewaySqliteRetryTotal()
  };
  const commandStore =
    options.commandStore ??
    (await createGatewayCommandStore(commandStoreFactoryOptions));
  const profileStore =
    options.profileStore ??
    (await createGatewayPlayerProfileStore(commandStoreFactoryOptions));
  const growthBaselineStore =
    options.growthBaselineStore ??
    (await createPlayerGrowthBaselineStore(commandStoreFactoryOptions));
  const playerFunnelStore = await createPlayerFunnelStore(commandStoreFactoryOptions);
  const playerFunnel = createPlayerFunnelTracker({ store: playerFunnelStore, now: () => Date.now(), isAiPlayerId: (playerId) => playerId.startsWith("ai-"), onStoreError: (operation, error) => app.log.warn({ err: error, operation }, "player funnel store write failed") });
  const authBindingStore =
    options.authBindingStore ??
    (await createGatewayAuthBindingStore(commandStoreFactoryOptions));
  const { rallyLinkStore, sectorWaitlistStore, publicProfileLinkStore } = await createGatewayJoinStores(commandStoreFactoryOptions);
  const galaxyPlanetStore =
    options.galaxyPlanetStore ??
    (await createGalaxyPlanetStore(commandStoreFactoryOptions));
  const hostedGalaxy = await wireHostedGalaxyCredit({ publicKey: options.hostedGalaxyCreditPublicKey, ...(options.hostedGalaxyCrowningStore ? { existingStore: options.hostedGalaxyCrowningStore } : {}), storeOptions: commandStoreFactoryOptions, listSeasonArchives: () => simulationClient.listSeasonArchives(), getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), authBindingStore }), galaxySenateStore = options.galaxySenateStore ?? (await createGalaxySenateStore(commandStoreFactoryOptions)), galaxyDefenseCampaignStore = options.galaxyDefenseCampaignStore ?? (await createGalaxyDefenseCampaignStore(commandStoreFactoryOptions)), { galaxyEconomyStore, stop: stopGalaxyCycleScheduler } = await wireGalaxyEconomy({ ...(options.galaxyEconomyStore ? { existingStore: options.galaxyEconomyStore } : {}), storeOptions: commandStoreFactoryOptions, authBindingStore, galaxySenateStore, listSeasonArchives: hostedGalaxy.listGalaxyArchives, getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), onError: (error) => app.log.error({ err: error }, "galaxy cycle tick failed") }), { stop: stopGalaxySenateScheduler } = await wireGalaxySenate({ existingStore: galaxySenateStore, storeOptions: commandStoreFactoryOptions, authBindingStore, galaxyEconomyStore, galaxyDefenseCampaignStore, listSeasonArchives: hostedGalaxy.listGalaxyArchives, getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), onError: (error) => app.log.error({ err: error }, "galaxy senate tick failed") }), galaxyBattleLogStore = options.galaxyBattleLogStore ?? (await createGalaxyBattleLogStore(commandStoreFactoryOptions)), galaxyExplorationStore = options.galaxyExplorationStore ?? (await createGalaxyExplorationStore(commandStoreFactoryOptions)), { galaxyFleetStore, stop: stopGalaxyFleetScheduler } = await wireGalaxyFleets({ ...(options.galaxyFleetStore ? { existingStore: options.galaxyFleetStore } : {}), storeOptions: commandStoreFactoryOptions, galaxyEconomyStore, galaxyBattleLogStore, galaxyDefenseCampaignStore, galaxyExplorationStore, onError: (error) => app.log.error({ err: error }, "galaxy fleet tick failed") }), { galaxyDukeService, stop: stopGalaxyDukeScheduler } = await wireGalaxyDuke({ storeOptions: commandStoreFactoryOptions, authBindingStore, galaxyEconomyStore, galaxyBattleLogStore, galaxyDefenseCampaignStore, galaxyExplorationStore, galaxyPlanetStore, listSeasonArchives: hostedGalaxy.listGalaxyArchives, getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), onCounter: (counter) => app.log.warn({ counter }, "galaxy duke guard fired"), onError: (error) => app.log.error({ err: error }, "galaxy duke tick failed") });
  const sovereignSiegeEngineStrike = await createSovereignSiegeEngineStrikeGatewayIntegration(commandStoreFactoryOptions);
  const emailAlerts = createEmailAlertService({
    authBindingStore,
    profileStore,
    ...(options.emailAlerts ?? {}),
    log: {
      error: (payload, message) => app.log.error(payload, message)
    }
  });
  const sendGameplayEmailAlert = createGameplayEmailAlertSender({
    recordGatewayEvent,
    logError: (payload, message) => app.log.error(payload, message)
  });

  const notifySeasonStarted = (): void =>
    notifySeasonStartedImpl({
      listSeasonArchives: () => simulationClient.listSeasonArchives(),
      listPlayersWithEmail: () => authBindingStore.listAllWithEmail(),
      sendSeasonStartAlert: (input) => emailAlerts.sendSeasonStartAlert(input),
      sendGameplayEmailAlert,
      onError: (error, context) => app.log.error({ err: error instanceof Error ? error.message : String(error) }, context)
    });

  const authIdentityCacheTtlMs = Math.max(0, Number(process.env.GATEWAY_AUTH_IDENTITY_CACHE_TTL_MS ?? 300_000));
  const authBindingCache = new Map<string, { value: ResolvedGatewayAuthBinding; expiresAt: number }>();
  const cachedReconcileGatewayAuthBinding = async (
    identity: Parameters<typeof reconcileGatewayAuthBinding>[0]
  ): Promise<ResolvedGatewayAuthBinding> => {
    if (!identity.authUid || authIdentityCacheTtlMs <= 0) {
      return reconcileGatewayAuthBinding(identity, authBindingStore);
    }
    const now = Date.now();
    const cached = authBindingCache.get(identity.authUid);
    if (cached && cached.expiresAt > now && cached.value.isGuest === identity.isGuest) return cached.value;
    const fresh = await reconcileGatewayAuthBinding(identity, authBindingStore);
    authBindingCache.set(identity.authUid, { value: fresh, expiresAt: now + authIdentityCacheTtlMs });
    return fresh;
  };
  const { get: cachedProfileGet, invalidate: invalidateProfileCache, sweep: sweepProfileCache } = createProfileCache(profileStore, Math.max(0, Number(process.env.GATEWAY_PROFILE_CACHE_TTL_MS ?? 300_000)));
  const { resolveLogin, resolveHttpBearerIdentity } = createAuthResolvers({
    options, bindings: authBindingStore, reconcile: cachedReconcileGatewayAuthBinding,
    getAuthIdentities: () => legacySnapshotBootstrap?.authIdentities,
    onReject: () => gatewayMetrics.incrementAuthVerificationRejectedTotal(),
    onRejectReason: (reason) => app.log[reason.endsWith("_ticket") || reason === "missing_account" ? "warn" : "debug"]({ reason }, "gateway_auth_token_rejected")
  });
  const activeRallyAnchorForOwner = async (ownerPlayerId: string): Promise<RallyAnchor | undefined> => {
    const snapshot = await simulationClient.subscribePlayer(
      ownerPlayerId,
      JSON.stringify({ mode: "bootstrap-only", emitBootstrapEvent: false, trigger: "gateway_rally_auth_anchor" })
    );
    return rallyAnchorFromTiles(ownerPlayerId, snapshot.tiles);
  };
  const rallySeasonIsActive = async (): Promise<boolean> => {
    try {
      return (await simulationClient.getCurrentSeasonSummary()).status === "active";
    } catch {
      return false;
    }
  };

  const retrySimulationRpc = createSimulationRpcRetry(resolveSimulationRpcRetryConfig(options.simulationRpcRetryAttempts, process.env));

  const liveSubscriptionNamespace = await (async (): Promise<string> => {
    const namespaceClient = simulationClient as typeof simulationClient & { getSubscriptionNamespace?: () => Promise<string> };
    if (typeof namespaceClient.getSubscriptionNamespace !== "function") {
      throw new Error("simulation client GetSubscriptionNamespace RPC is unavailable");
    }
    return retryStartup("gateway getSubscriptionNamespace", () => namespaceClient.getSubscriptionNamespace!(), {
      onAttemptFailed: (error, attempt, delayMs) => {
        console.warn(
          `[gateway] getSubscriptionNamespace attempt ${attempt} failed; retrying in ${delayMs}ms:`,
          error instanceof Error ? error.message : String(error)
        );
      }
    });
  })();
  const { seededPlayerIds, evictSeededPlayerId } = createSeededPlayerTracker((playerId) => playerSubscriptions.socketsForPlayer(playerId));
  const playerSubscriptions = createPlayerSubscriptions<import("ws").WebSocket, Awaited<ReturnType<typeof simulationClient.subscribePlayer>>>({
    subscribePlayer: (playerId, subscriptionKey) => {
      const hasSnapshot = seededPlayerIds.has(playerId);
      return simulationClient.subscribePlayer(
        playerId,
        JSON.stringify({ emitBootstrapEvent: false, trigger: "gateway_live_subscribe", omitTiles: hasSnapshot, spectate: playerHasFogDisabledSocket(playerId), ...(subscriptionKey ? { subscriptionKey } : {}) })
      );
    },
    unsubscribePlayer: (playerId, subscriptionKey) => simulationClient.unsubscribePlayer(playerId, subscriptionKey),
    subscriptionNamespace: liveSubscriptionNamespace
  });
  const playerMessageReplay = createPlayerMessageReplay<import("ws").WebSocket>({ maxEntries: 20_000, onSizeChange: (n) => gatewayMetrics.setReachReplayEntries(n), onEvict: () => gatewayMetrics.incrementReachReplayEvictionsTotal() }); // see player-message-replay.ts
  const tileDetailFetchByKey = new Map<string, Promise<PlayerSubscriptionSnapshot | undefined>>();
  const fetchTileDetailFromSim = async (
    playerId: string,
    x: number,
    y: number,
    fullVisibility: boolean
  ): Promise<PlayerSubscriptionSnapshot | undefined> => {
    const fetchKey = `${playerId}:${x}:${y}:${fullVisibility ? "full" : "visible"}`;
    const existing = tileDetailFetchByKey.get(fetchKey);
    if (existing) return existing;
    const fetchRpc = simulationClient.fetchTileDetail;
    if (typeof fetchRpc !== "function") {
      return undefined;
    }
    const fetchPromise = retrySimulationRpc(
      "gateway tile detail fetch",
      () => fetchRpc(playerId, x, y, fullVisibility),
      simulationSubscribeTimeoutMs,
      (error, attempt) => {
        recordGatewayEvent("warn", "gateway_tile_detail_fetch_retry", {
          playerId,
          x,
          y,
          fullVisibility,
          attempt,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    )
      .then((result) => {
        let updatedSnapshot: PlayerSubscriptionSnapshot | undefined;
        playerSubscriptions.updateSnapshot(playerId, (snapshot) => {
          const merged = mergeTileDetailIntoSnapshot(snapshot, result.tiles, result.upkeepLastTick, playerId);
          updatedSnapshot = merged;
          return merged;
        });
        syncGatewaySnapshotMetricsFromCache(playerId);
        recordGatewayEvent("info", "gateway_tile_detail_fetch_ready", {
          playerId,
          x,
          y,
          fullVisibility,
          tileCount: result.tiles.length
        });
        return updatedSnapshot;
      })
      .finally(() => {
        tileDetailFetchByKey.delete(fetchKey);
      });
    tileDetailFetchByKey.set(fetchKey, fetchPromise);
    return fetchPromise;
  };
  const profileOverrides = createPlayerProfileOverrides();
  const seedPlayers = createSeedPlayers(simulationSeedProfile);
  const seasonalAiPlayerIds = simulationSeedProfile === "default" ? seasonalDefaultAiPlayerIds(options.aiPlayerCount) : [];
  const seededAiPlayerIds = new Set([
    ...[...seedPlayers.values()]
      .filter((player) => player.isAi)
      .map((player) => player.id),
    ...seasonalAiPlayerIds
  ]);
  const colorDeps = { profileStore, profileOverrides, contestPlayerIds: createContestPlayerIdsSource(() => simulationClient.getCurrentSeasonSummary()) }; // build-taken-color-set.ts

  await seedAiColors(seededAiPlayerIds, async (id, color) => {
    await profileStore.setTileColor(id, color);
    profileOverrides.upsert(id, { tileColor: color });
  }, undefined, await humanColorsForAiSeeding(seededAiPlayerIds, colorDeps), await storedAiColors(seededAiPlayerIds, profileStore));

  const buildTakenColorSet = (excludePlayerId: string): Promise<Set<string>> => buildTakenColorSetFrom(excludePlayerId, colorDeps);
  const buildTakenNameSet = (excludePlayerId: string): Promise<Set<string>> => buildTakenNameSetFrom(excludePlayerId, { profileStore, profileOverrides });
  const runProfileExclusive = createSerialLock();
  const provisionGuest = (playerId: string) => provisionGuestProfile({ profileStore, profileOverrides, buildTakenNameSet, buildTakenColorSet, runExclusive: runProfileExclusive, invalidateProfileCache, onProvisioned: () => gatewayMetrics.incrementGuestProfileProvisionedTotal(), assignDefaultCrest: (id, crest) => accountCosmetics.assignDefaultCrest(id, crest),
    broadcastStyle: (id, name, tileColor) => { const payload = preSerializeBroadcast({ type: "PLAYER_STYLE", playerId: id, name, tileColor }); for (const target of playerSubscriptions.allSockets()) queueOrSendSessionPayload(target, payload); } }, playerId);

  const initialSocialPlayerNamesById = new Map<string, string>();
  if (legacySnapshotBootstrap) {
    for (const profile of legacySnapshotBootstrap.playerProfiles.values()) {
      initialSocialPlayerNamesById.set(profile.id, profile.name ?? profile.id);
    }
  } else {
    for (const player of seedPlayers.values()) {
      initialSocialPlayerNamesById.set(player.id, initialSocialNameForSeedPlayer(player.id, player.name));
    }
    for (const playerId of seasonalAiPlayerIds) {
      initialSocialPlayerNamesById.set(playerId, initialSocialNameForSeedPlayer(playerId, undefined));
    }
  }
  for (const profile of await profileStore.listAllNamed()) {
    if (profile.name && !initialSocialPlayerNamesById.has(profile.playerId)) {
      initialSocialPlayerNamesById.set(profile.playerId, profile.name);
    }
  }
  const initialSocialPlayers = [...initialSocialPlayerNamesById].map(([id, name]) => ({ id, name }));
  const socialStore =
    options.socialStore ?? (await createGatewaySocialStore(commandStoreFactoryOptions));
  const persistedSocialSnapshot = socialStore.loadSnapshot();
  if (options.now) socialStore.pruneExpired(options.now());
  else socialStore.pruneExpired(Date.now());
  const socialState = buildGatewaySocialState(socialStore, persistedSocialSnapshot, initialSocialPlayers, options.now);
  const fallbackTileDeltasByCommandId = new Map<
    string,
    Array<{ x: number; y: number; ownerId?: string; ownershipState?: string }>
  >();
  // Tracks commandIds whose per-player TILE_DELTA_BATCH side effects (persistence,
  // global-status broadcast scheduling) have already been triggered, so the N
  // per-player events emitted by the simulation for one command only fire those
  // side effects once. Bounded by periodic cleanup since the simulation never
  // resurrects a commandId.
  const persistedTileDeltaCommandIds = new Set<string>();
  const persistedTileDeltaCommandIdsMaxEntries = 10_000;
  const fullVisibilityReplacementPayloadCache = createFullVisibilityReplacementPayloadCache({
    jsonSafeTileDeltaBatch,
    jsonByteSize
  });
  const revealMapChunkCache = createRevealMapChunkCache({
    jsonSafeTileDeltaBatch
  });
  let revealMapPayloadBuild: Promise<RevealMapPayloadSet> | undefined;
  // Bound how much reveal-map traffic the gateway can stream at once. A reveal wave from many
  // players otherwise produces N parallel chunk streams that all share the event loop with
  // gameplay messages; the cap keeps that fanout predictable.
  const MAX_CONCURRENT_REVEAL_STREAMS = 24;
  const REVEAL_REQUEST_COOLDOWN_MS = 5_000;
  const activeRevealStreamSockets = new Set<import("ws").WebSocket>();
  const lastRevealRequestMsByPlayerId = new Map<string, number>();
  // Bounds the flood a single connection can push at the simulation: idempotency/dedup
  // only catches *repeated* commandId/clientSeq, not a fast-incrementing stream of new
  // ones, so nothing else stops SETTLE/BUILD_*/CANCEL_* spam without this.
  const commandRateLimiter = new CommandRateLimiter({ capacity: COMMAND_RATE_LIMIT_CAPACITY, refillPerSecond: COMMAND_RATE_LIMIT_REFILL_PER_SECOND });
  // Fog-disabled sessions stay current through unfiltered live deltas (setSpectating below),
  // never through full-world resubscribes. Stale-toggle rules live in fog-live-refresh.ts.
  const fogIntent = createFogIntentTracker();
  const sessionsBySocket = new WeakMap<import("ws").WebSocket, SocketSession>();
  const wsHeartbeat = createWebSocketHeartbeat({ intervalMs: Math.max(1_000, options.wsHeartbeatIntervalMs ?? Number(process.env.GATEWAY_WS_HEARTBEAT_INTERVAL_MS ?? 30_000)) });
  const gatewaySnapshotByPlayerId = new Map<string, PlayerSubscriptionSnapshot>();
  type GatewaySnapshotCacheSummary = {
    entryCount: number;
    totalBytes: number;
    topEntries: PlayerSubscriptionSnapshotCacheSummary["topEntries"];
  };
  let lastGatewaySnapshotCacheSummary: GatewaySnapshotCacheSummary = {
    entryCount: 0,
    totalBytes: 0,
    topEntries: []
  };
  const refreshGatewaySnapshotCacheMetrics = (): GatewaySnapshotCacheSummary => {
    const cacheSummary = summarizePlayerSubscriptionSnapshotCache(gatewaySnapshotByPlayerId.entries());
    gatewayMetrics.setGatewaySnapshotCache({ entries: cacheSummary.entryCount, bytes: cacheSummary.totalSnapshotJsonBytes });
    lastGatewaySnapshotCacheSummary = {
      entryCount: cacheSummary.entryCount,
      totalBytes: cacheSummary.totalSnapshotJsonBytes,
      topEntries: cacheSummary.topEntries
    };
    return lastGatewaySnapshotCacheSummary;
  };
  const syncGatewaySnapshotMetricsFromCache = (playerId: string): void => {
    // Only mutate the per-player map here (cheap). The expensive
    // summarize-everything pass runs once per second on the metrics tick
    // (see gatewayMetricsTimer below) — keeping it on per-event paths
    // (TILE_DELTA_BATCH, player-message fan-out) caused gateway OOMs by
    // re-JSON.stringify-ing every cached snapshot on every event.
    const snapshot = playerSubscriptions.snapshotForPlayer(playerId);
    if (!snapshot) {
      gatewaySnapshotByPlayerId.delete(playerId);
      return;
    }
    gatewaySnapshotByPlayerId.set(playerId, snapshot);
  };
  const recordGatewaySnapshotDiagnostics = (
    playerId: string,
    snapshot: PlayerSubscriptionSnapshot,
    options: { trigger: string; fullVisibility: boolean; socketCount: number; payloadJsonBytes: number }
  ) => {
    const measure = measurePlayerSubscriptionSnapshot(snapshot);
    gatewaySnapshotByPlayerId.set(playerId, snapshot);
    // Read the latest summary (refreshed once per second on the metrics tick)
    // instead of recomputing here. With N simultaneous fog refreshes (e.g. a
    // satellite reveal wave) inline-summarizing would be O(N²) work in a
    // burst. Up to 1s staleness is fine for diagnostics.
    const cacheSummary = lastGatewaySnapshotCacheSummary;
    const memory = process.memoryUsage();
    const rssMb = memory.rss / (1024 * 1024);
    const heapUsedMb = memory.heapUsed / (1024 * 1024);
    gatewayMetrics.observeGatewaySnapshotBuild({
      trigger: options.trigger,
      playerId,
      fullVisibility: options.fullVisibility ? 1 : 0,
      tileCount: measure.tileCount,
      snapshotJsonBytes: measure.snapshotJsonBytes,
      tilesJsonBytes: measure.tilesJsonBytes,
      worldStatusJsonBytes: measure.worldStatusJsonBytes,
      cacheEntries: cacheSummary.entryCount,
      cacheBytes: cacheSummary.totalBytes,
      socketCount: options.socketCount,
      rssMb,
      heapUsedMb
    });
    recordGatewayEvent("info", "gateway_snapshot_diagnostics", {
      trigger: options.trigger,
      playerId,
      fullVisibility: options.fullVisibility,
      tileCount: measure.tileCount,
      snapshotJsonBytes: measure.snapshotJsonBytes,
      tilesJsonBytes: measure.tilesJsonBytes,
      worldStatusJsonBytes: measure.worldStatusJsonBytes,
      payloadJsonBytes: options.payloadJsonBytes,
      cacheEntries: cacheSummary.entryCount,
      cacheBytes: cacheSummary.totalBytes,
      cacheTopPlayers: cacheSummary.topEntries,
      socketCount: options.socketCount,
      rssMb,
      heapUsedMb
    });
  };
  const recordCommandSocketDelivery = (
    event: "gateway_command_payload_sent" | "gateway_command_payload_queued",
    socket: import("ws").WebSocket,
    payload: unknown
  ): void => {
    const commandId = readPayloadCommandId(payload);
    if (!commandId) return;
    const payloadType = readPayloadType(payload);
    const session = sessionsBySocket.get(socket);
    const target = readPayloadTarget(payload);
    const deliveryEvent = event === "gateway_command_payload_sent" && socket.readyState !== socket.OPEN ? "gateway_command_payload_skipped" : event;
    recordGatewayEvent("info", deliveryEvent, {
      commandId,
      ...(payloadType ? { payloadType } : {}),
      ...(session?.playerId ? { playerId: session.playerId } : {}),
      ...(session ? { channel: session.channel, initSent: session.initSent } : {}),
      ...(target ? { targetX: target.x, targetY: target.y } : {})
    });
  };
  const ignoredLegacyMessageTypes = new Set<string>(
    supportedClientMessageTypes.filter((messageType) => !migratedDurableCommandTypes.has(messageType))
  );
  const accountCosmetics = await createAccountCosmeticsGatewayIntegration(commandStoreFactoryOptions, { preSerializeBroadcast, allSockets: () => playerSubscriptions.allSockets(), socketsForPlayer: (playerId) => playerSubscriptions.socketsForPlayer(playerId), queueOrSendSessionPayload: (s, p) => queueOrSendSessionPayload(s, p), log: (message, detail) => app.log.warn(detail, message), getCurrentSeasonId: async () => { try { return (await simulationClient.getCurrentSeasonSummary()).seasonId; } catch { return undefined; } }, aiPlayerIds: seededAiPlayerIds });
  const seasonLobby = createSeasonLobbyGatewayIntegration({ preSerializeBroadcast, allSockets: () => playerSubscriptions.allSockets(), queueOrSendSessionPayload: (s, p) => queueOrSendSessionPayload(s, p), profileOverrides, profileStore, invalidateProfileCache, fallbackName: (playerId) => socialRegistrationNameFor(playerId, playerId), getTitle: (playerId) => accountCosmetics.titleOf(playerId) }); const getWorldPulseActivity = createWorldPulseActivitySource({ getActivityDashboard: () => simulationClient.getActivityDashboard(), getSeasonPowerScore: async () => { const season = await simulationClient.getCurrentSeasonSummary(); return { seasonId: season.seasonId, powerScore: (await hydrateCurrentSeasonSummaryDisplayNames(season, profileStore)).overall }; }, getSocialSnapshot: () => socialStore.loadSnapshot(), growthBaselineStore });
  const nextContest = createGatewayNextContest({
    simulationClient, store: sectorWaitlistStore, singleContest: options.hostedSector !== undefined, recordGatewayEvent: (level, event, payload) => recordGatewayEvent(level, event, payload),
    onSeasonStarted: (seasonId, force) => { socialStore.clearSeasonData(); socialState.resetAfcCampaign(); diplomacySocket.resetAiDiplomacyMemory(); seasonLobby.roster.reset(); slackAlerter?.alertSeasonStarted(seasonId, force); notifySeasonStarted(); },
    broadcast: (payload) => { const updatePayload = preSerializeBroadcast(payload); for (const s of playerSubscriptions.allSockets()) queueOrSendSessionPayload(s, updatePayload); }
  });

  registerGatewayHttpRoutes(
    app,
    buildGatewayHttpRoutesDeps(app, {
      startupStartedAt,
      ...(options.simulationAddress ? { simulationAddress: options.simulationAddress } : {}),
      simulationSeedProfile,
      simulationHealth,
      ...(options.snapshotDir ? { snapshotDir: options.snapshotDir } : {}),
      ...(legacySnapshotBootstrap ? { legacySnapshotBootstrap } : {}),
      recentGatewayEvents,
      buildAttackDebug,
      buildAttackTraces,
      playerSyncDiagnosticSnapshot: commandDiagnostics.snapshot,
      gatewayMetrics,
      ...(options.simMetricsUrl ? { simMetricsUrl: options.simMetricsUrl } : {}),
      ...(options.simDiagnostics ? { simDiagnostics: options.simDiagnostics } : {}),
      simulationClient,
      profileStore,
      growthBaselineStore,
      ...(options.playOrigin ? { playOrigin: options.playOrigin } : {}),
      resolveHttpBearerIdentity,
      rallyLinkStore, sectorWaitlistStore, publicProfileLinkStore,
      galaxyPlanetStore, galaxyEconomyStore, galaxySenateStore,
      galaxyDefenseCampaignStore, galaxyFleetStore, galaxyBattleLogStore, galaxyExplorationStore, galaxyDukeService,
      sovereignSiegeEngineStrikeStore: sovereignSiegeEngineStrike.store,
      accountCosmetics,
      authBindingStore, emailAlertConfig: options.emailAlerts, invalidateProfileCache, ...(options.playerReportGithubIssues ? { playerReportGithubIssues: options.playerReportGithubIssues } : {}),
      disconnectDeletedPlayer: (playerId) => {
        for (const socket of playerSubscriptions.socketsForPlayer(playerId)) socket.close(4003, "account_deleted");
      },
      hostedGalaxy, admin: { apiToken: options.adminApiToken, email: options.adminEmail, singleContest: options.hostedSector !== undefined, hostedSectorId: options.hostedSector?.sectorId },
      alertPlayerBugReport: (report: BugReportInput) => emailAlerts.sendBugReportAlert(report), alertPlayerSuggestion: (report: BugReportInput) => emailAlerts.sendSuggestionAlert(report),
      ...(slackAlerter ? { alertSeasonStarted: (seasonId: string, force: boolean) => { slackAlerter!.alertSeasonStarted(seasonId, force); nextContest.reset(); } } : {}),
      onSeasonStarted: () => { socialStore.clearSeasonData(); socialState.resetAfcCampaign(); diplomacySocket.resetAiDiplomacyMemory(); nextContest.reset(); seasonLobby.roster.reset(); }, getSocialSnapshot: () => socialStore.loadSnapshot(),
      snapshotForPlayer: socialState.snapshotForPlayer,
      playerFunnel: { store: playerFunnelStore, tracker: playerFunnel }
    })
  );

  const queueOrSendSessionPayload = (socket: import("ws").WebSocket, payload: unknown): void => {
    const session = sessionsBySocket.get(socket);
    if (!session || session.initSent) {
      sendJson(socket, payload);
      recordCommandSocketDelivery("gateway_command_payload_sent", socket, payload);
      return;
    }
    session.pendingPayloads.push(payload);
    recordCommandSocketDelivery("gateway_command_payload_queued", socket, payload);
  };

  const fanoutPlayerPayloads = (payloadsByPlayerId: Map<string, unknown[]>): void => {
    for (const [playerId, payloads] of payloadsByPlayerId) {
      const sockets = [...playerSubscriptions.socketsForPlayer(playerId)];
      if (sockets.length === 0) continue;
      for (const payload of payloads) {
        const broadcast = sockets.length > 1 ? preSerializeBroadcast(payload) : payload;
        for (const targetSocket of sockets) {
          queueOrSendSessionPayload(targetSocket, broadcast);
        }
      }
    }
  };

  const { syncTruceToSimulation, syncExpiredTruces } = createTruceSimulationSync({
    initialTrucePairs: persistedSocialSnapshot.activeTruces.map((truce): [string, string] => [truce.playerAId, truce.playerBId]),
    simulationClient, simulationHealth, socialState, simulationSubmitTimeoutMs,
    withTimeout, markSimulationReady, handleSubmitError, recordGatewayEvent
  });
  const ephemeralSimCommands = createEphemeralSimCommands({
    submitCommand: (command) => withTimeout(simulationClient.submitCommand(command), simulationSubmitTimeoutMs, `gateway ${command.type.toLowerCase()}`),
    isSimulationConnected: () => simulationHealth.connected, now: () => Date.now(),
    logWarn: (error, message) => app.log.warn({ err: error }, message),
    onStrandedRegionCheck: (outcome) => gatewayMetrics.incrementStrandedRegionCheck(outcome)
  });
  const diplomacySocket = buildDiplomacySocketHandler({
    socialState, seededAiPlayerIds, sendJson, fanoutPlayerPayloads, syncTruceToSimulation, syncAllianceToSimulation, recordGatewayEvent, sendGameplayEmailAlert, gatewayMetrics, aiDiplomacyMemory: buildAiDiplomacyMemoryPersistence(socialStore, persistedSocialSnapshot),
    ensureSubscribed: (playerId) => playerSubscriptions.ensureSubscribed(playerId),
    cachedSnapshotForPlayer: (playerId) => playerSubscriptions.snapshotForPlayer(playerId),
    hasLiveSocket: (playerId) => playerSubscriptions.socketsForPlayer(playerId).size > 0,
    sendAllianceRequestAlert: emailAlerts.sendAllianceRequestAlert, sendAllianceBreakAlert: emailAlerts.sendAllianceBreakAlert, sendTruceRequestAlert: emailAlerts.sendTruceRequestAlert, sendTruceEndingAlert: emailAlerts.sendTruceEndingAlert,
    onDiplomacyInteraction: (playerId, targetPlayerId, kind) => playerFunnel.onDiplomacyInteraction(playerId, targetPlayerId, kind), guideProgressOf: (playerId) => cachedProfileGet(playerId), contactProfileOf: (playerId) => cachedProfileGet(playerId), aiEnvoyProfiles: profileStore, aiEnvoyTitleOf: (playerId) => accountCosmetics.titleOf(playerId),
    submitSimulationCommand: (command) => withTimeout(simulationClient.submitCommand(command), simulationSubmitTimeoutMs, "gateway diplomacy settlement"),
    isSimulationConnected: () => simulationHealth.connected,
    simulationReads: simulationClient, houseThreads: { store: socialStore.houseThreads, lastSeen: () => playerFunnelStore.listPlayers(), isGuestHouse: async (id) => (await cachedProfileGet(id))?.profileComplete === false } // house-thread-service.ts
  });
  const refreshPlayerFogSnapshot = async (
    playerId: string,
    fogDisabled: boolean,
    options?: { includeFogUpdate?: boolean; reason?: string; commandId?: string; intentGeneration?: number }
  ): Promise<void> => {
    const intentGeneration = options?.intentGeneration ?? fogIntent.current(playerId);
    recordGatewayEvent("info", "gateway_fog_refresh_started", {
      playerId,
      fogDisabled,
      includeFogUpdate: options?.includeFogUpdate === true,
      ...(options?.reason ? { reason: options.reason } : {}),
      ...(options?.commandId ? { commandId: options.commandId } : {})
    });
    try {
      const snapshot = await withTimeout(
        simulationClient.subscribePlayer(
          playerId,
          JSON.stringify({
            fullVisibility: fogDisabled,
            spectate: fogDisabled,
            emitBootstrapEvent: false,
            trigger: fogDisabled ? "gateway_fog_refresh" : "gateway_fog_restore"
          })
        ),
        simulationSubscribeTimeoutMs,
        fogDisabled ? "gateway fog resubscribe" : "gateway fog restore resubscribe"
      );
      // A newer fog toggle landed while this resubscribe was in flight; applying
      // it would undo that toggle (e.g. re-reveal the map right after "restore fog").
      if (!fogIntent.isCurrent(playerId, intentGeneration)) {
        recordGatewayEvent("info", "gateway_fog_refresh_superseded", { playerId, fogDisabled, ...(options?.reason ? { reason: options.reason } : {}) });
        return;
      }
      playerSubscriptions.seedSnapshot(playerId, snapshot);
      const { payload: replacementSnapshot, payloadJsonBytes: replacementSnapshotJsonBytes } =
        fullVisibilityReplacementPayloadCache.get(snapshot);
      const targetSockets = [...playerSubscriptions.socketsForPlayer(playerId)];
      recordGatewaySnapshotDiagnostics(playerId, snapshot, {
        trigger: fogDisabled ? "gateway_fog_refresh" : "gateway_fog_restore",
        fullVisibility: fogDisabled,
        socketCount: targetSockets.length,
        payloadJsonBytes: replacementSnapshotJsonBytes
      });
      recordGatewayEvent("info", "gateway_fog_refresh_snapshot_ready", {
        playerId,
        fogDisabled,
        tileCount: snapshot.tiles.length,
        socketCount: targetSockets.length,
        ...(options?.reason ? { reason: options.reason } : {}),
        ...(options?.commandId ? { commandId: options.commandId } : {})
      });
      const replacementBroadcast =
        targetSockets.length > 1 ? preSerializeBroadcast(replacementSnapshot) : replacementSnapshot;
      for (const targetSocket of targetSockets) {
        const targetSession = sessionsBySocket.get(targetSocket);
        if (!targetSession) continue;
        targetSession.fogDisabled = fogDisabled;
        if (options?.includeFogUpdate === true) {
          queueOrSendSessionPayload(targetSocket, { type: "FOG_UPDATE", fogDisabled });
        }
        queueOrSendSessionPayload(targetSocket, replacementBroadcast);
        if (fogDisabled) viewportDetails.refresh(targetSocket, targetSession);
      }
      recordGatewayEvent("info", "gateway_fog_refresh_sent", {
        playerId,
        fogDisabled,
        socketCount: targetSockets.length,
        includeFogUpdate: options?.includeFogUpdate === true,
        ...(options?.reason ? { reason: options.reason } : {}),
        ...(options?.commandId ? { commandId: options.commandId } : {})
      });
    } catch (error) {
      recordGatewayEvent("error", "gateway_fog_refresh_failed", {
        playerId,
        fogDisabled,
        includeFogUpdate: options?.includeFogUpdate === true,
        ...(options?.reason ? { reason: options.reason } : {}),
        ...(options?.commandId ? { commandId: options.commandId } : {}),
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  };

  const playerHasFogDisabledSocket = (playerId: string): boolean =>
    [...playerSubscriptions.socketsForPlayer(playerId)].some((playerSocket) => sessionsBySocket.get(playerSocket)?.fogDisabled === true);
  // A revealed map stays current through unfiltered live deltas from the
  // simulation (spectating), never by re-requesting the whole world.
  const setSpectating = (playerId: string, spectating: boolean): Promise<unknown> => withTimeout(
    simulationClient.subscribePlayer(playerId, JSON.stringify({ spectateOnly: true, spectate: spectating, emitBootstrapEvent: false, trigger: "gateway_spectate" })),
    simulationSubscribeTimeoutMs, "gateway spectate");
  const syncSpectating = (playerId: string): void => {
    const spectating = playerHasFogDisabledSocket(playerId);
    void setSpectating(playerId, spectating).catch((error: unknown) =>
      recordGatewayEvent("warn", "gateway_spectate_sync_failed", { playerId, spectating, error: error instanceof Error ? error.message : String(error) }));
  };

  const revealMapPayloadSet = async (playerId: string): Promise<RevealMapPayloadSet> => {
    // Never reuse a finished export: changes no subscriber could see never reach the gateway to invalidate it.
    if (!revealMapPayloadBuild) {
      const buildStartedAt = Date.now();
      revealMapPayloadBuild = (async () => {
        const snapshot = await withTimeout(
          simulationClient.subscribePlayer(
            playerId,
            JSON.stringify({
              mode: "bootstrap-only",
              fullVisibility: true,
              emitBootstrapEvent: false,
              trigger: "gateway_reveal_map"
            })
          ),
          simulationSubscribeTimeoutMs,
          "gateway reveal map snapshot"
        );
        const payloadSet = revealMapChunkCache.getOrCreate(snapshot);
        const buildDurationMs = Date.now() - buildStartedAt;
        gatewayMetrics.observeRevealSnapshotBuildMs(buildDurationMs);
        gatewayMetrics.observeRevealSnapshotBytes(payloadSet.payloadJsonBytes);
        gatewayMetrics.setRevealCacheEntries(1);
        recordGatewayEvent("info", "gateway_reveal_map_snapshot_ready", {
          playerId,
          snapshotId: payloadSet.snapshotId,
          totalTiles: payloadSet.totalTiles,
          chunkCount: payloadSet.chunks.length,
          payloadJsonBytes: payloadSet.payloadJsonBytes,
          buildDurationMs
        });
        return payloadSet;
      })().finally(() => {
        revealMapPayloadBuild = undefined;
      });
    }
    return revealMapPayloadBuild;
  };

  const revealMapStream = createRevealMapStreamer({
    activeSockets: activeRevealStreamSockets,
    // Spectating starts before the export so no change can fall between the two.
    payloadSet: async (playerId) => { await setSpectating(playerId, true); return revealMapPayloadSet(playerId); },
    send: queueOrSendSessionPayload, sleep,
    onActiveStreams: (count) => gatewayMetrics.setRevealActiveStreams(count),
    onChunk: () => gatewayMetrics.incrementRevealChunksSent(1),
    onComplete: (socket) => { const session = sessionsBySocket.get(socket); if (session) viewportDetails.refresh(socket, session); },
    record: (event, fields) => recordGatewayEvent("info", event, fields)
  });
  const handleRevealMapRequest = createRevealMapRequestHandler({
    streamer: revealMapStream, activeStreamCount: () => activeRevealStreamSockets.size, maxConcurrentStreams: MAX_CONCURRENT_REVEAL_STREAMS,
    cooldownMs: REVEAL_REQUEST_COOLDOWN_MS, lastRequestMsByPlayerId: lastRevealRequestMsByPlayerId, now: Date.now,
    bumpFogIntent: (playerId) => { fogIntent.bump(playerId); }, syncSpectating, sendJson, record: recordGatewayEvent,
    foggedReplacement: (playerId) => { const fogged = playerSubscriptions.snapshotForPlayer(playerId); return fogged ? fullVisibilityReplacementPayloadCache.get(fogged).payload : undefined; }
  });
  const viewportDetails = createViewportDetailLoader({
    seasonForPlayer: (playerId) => playerSubscriptions.snapshotForPlayer(playerId)?.season,
    fetch: (playerId, x, y, fullVisibility, radius) => withTimeout(
      simulationClient.fetchTileDetail!(playerId, x, y, fullVisibility, radius),
      simulationSubscribeTimeoutMs, "gateway viewport detail"),
    send: (socket, tiles) => sendJson(socket, { type: "TILE_DELTA", updates: jsonSafeTileDeltaBatch(tiles) }),
    record: (outcome, fields) => recordGatewayEvent(outcome === "failed" ? "warn" : "info", `gateway_viewport_${outcome}`, fields)
  });

  let simulationEventChain = Promise.resolve();
  let simulationEventChainPending = 0;
  const processSimulationEvent = async (event: SimulationClientEvent): Promise<void> => {
      markSimulationReady();
      const clientSubmitted = intakeSimulationEvent(event, { recordGatewayEvent, pendingInputToStateByCommandId, observeInputToStateLatencyMs: (ms) => gatewayMetrics.observeGatewayInputToStateUpdateLatencyMs(ms), slowInputToStateWarnMs: slowGatewayInputToStateWarnMs, simulationHealth, now: () => Date.now() });
      if (playerFunnel.observeSimulationEvent(event, clientSubmitted)) return; // gateway-only ONBOARDING_MILESTONE, never relayed
      // The simulation never learns a human's real display name, so hydrate it
      // here unconditionally — these emails need it while the defender is
      // offline too, not just when they have a live socket below. See
      // aether-purge-alert-relay.ts for why ATTACK_ALERT and AETHER_PURGE_ALERT
      // share this one handler.
      if (event.eventType === "PLAYER_MESSAGE" && isAttackAlertLikeMessage(event.messageType)) {
        event.payload = await handleAttackAlertLikePlayerMessage(event.messageType, event.payload, {
          defenderPlayerId: event.playerId,
          profileStore,
          profileOverrides,
          liveProfileHydrationTimeoutMs,
          emailAlerts,
          sendGameplayEmailAlert,
          onHydrateError: (error) => app.log.warn({ err: error, commandId: event.commandId, playerId: event.playerId }, "failed to hydrate attack-alert-like caster live profile override")
        });
      }
      if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "PLAYER_RESPAWNED") handlePlayerRespawned(event.playerId, event.payload, { ...(slackAlerter ? { alertPlayerRespawned: (id, reason) => slackAlerter.alertPlayerRespawned(id, reason) } : {}), nameOf: (id) => socialState.playerNameOf(id), sendEmpireFellAlert: emailAlerts.sendEmpireFellAlert, sendGameplayEmailAlert });
      // docs/replenishment-update-plan.md D1/D11: purely a server-to-server signal (runtime-manpower-full-alert.ts only fires it while the player is offline), so there's nothing for a live client to render -- return before the socket-relay logic below.
      if (event.eventType === "PLAYER_MESSAGE" && event.messageType === "MANPOWER_FULL_ALERT") { sendGameplayEmailAlert("manpower_full", event.playerId, () => emailAlerts.sendManpowerFullAlert({ recipientPlayerId: event.playerId })); return; }
      if (relaySimulationBroadcastEvent(event, { allSockets: () => playerSubscriptions.allSockets(), socketGroups: () => playerSubscriptions.socketGroups(), sendToSocket: queueOrSendSessionPayload, preSerializeBroadcast, recordGatewayEvent, countSeasonRolloverResyncSockets: (count) => gatewayMetrics.incrementSeasonRolloverResyncSocketsTotal(count) })) return;
      if (event.playerId === "__broadcast__" && event.eventType === "PLAYER_MESSAGE" && event.messageType === "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT") {
        sovereignSiegeEngineStrike.handleBroadcastEvent(
          event.payload,
          (payload) => { for (const socket of playerSubscriptions.allSockets()) queueOrSendSessionPayload(socket, payload); },
          (error) => recordGatewayEvent("error", "gateway_sovereign_siege_engine_strike_persist_failed", { error: error instanceof Error ? error.message : String(error) })
        );
        return;
      }
      const sockets = playerSubscriptions.socketsForPlayer(event.playerId);
      if (sockets.size === 0) {
        if (!event.commandId.startsWith("bootstrap:") && !event.commandId.startsWith(DIPLOMACY_SETTLEMENT_COMMAND_PREFIX)) {
          recordGatewayEvent("warn", "gateway_simulation_event_no_subscribers", {
            commandId: event.commandId,
            playerId: event.playerId,
            eventType: event.eventType
          });
        }
        return;
      }
      if (event.eventType === "PLAYER_MESSAGE") {
        const recoveredPayload = isAttackAlertLikeMessage(event.messageType) ? event.payload : await hydrateAndRecoverPlayerMessage(event.payload, profileStore, profileOverrides, {
          timeoutMs: liveProfileHydrationTimeoutMs,
          withTimeout,
          onError: (error) => app.log.warn({ err: error, commandId: event.commandId, playerId: event.playerId }, "failed to hydrate live player profile overrides")
        });
        for (const targetSocket of sockets) {
          const session = sessionsBySocket.get(targetSocket);
          if (!session?.playerId) continue;
          playerSubscriptions.updateSnapshot(session.playerId, (snapshot) => applyPlayerMessageToSnapshot(snapshot, recoveredPayload));
          syncGatewaySnapshotMetricsFromCache(session.playerId);
        }
        event.payload = recoveredPayload;
        if (isReplayedPlayerMessage(recoveredPayload)) playerMessageReplay.observe(event.playerId, recoveredPayload, sockets); // REACH_UPDATE / AETHER_SHIELDS
      }
      if (event.eventType === "TECH_UPDATE" || event.eventType === "DOMAIN_UPDATE") {
        playerSubscriptions.updateSnapshot(event.playerId, (snapshot) =>
          applyPlayerMessageToSnapshot(snapshot, { type: event.eventType, ...event.payload })
        );
        syncGatewaySnapshotMetricsFromCache(event.playerId);
      }
      // TILE_DELTA_BATCH: the simulation now emits one event per subscribed
      // player with their visibility-filtered tileDeltas, so this branch runs
      // per-player. Persistence is keyed off commandId and must fire exactly
      // once per command — dedup across the N per-player events that share a
      // commandId.
      if (event.eventType === "TILE_DELTA_BATCH") {
        revealMapChunkCache.clear();
        gatewayMetrics.setRevealCacheEntries(0);
        // A spectator's unfiltered copy goes only to the revealed sockets; never into the cache.
        if (event.spectator === true) {
          const spectatorBroadcast = preSerializeBroadcast({ type: "TILE_DELTA_BATCH", commandId: event.commandId, tiles: jsonSafeTileDeltaBatch(event.tileDeltas) });
          for (const targetSocket of selectSocketsForTileDeltaBatchByPlayer(sockets, (candidate) => sessionsBySocket.get(candidate))) {
            if (sessionsBySocket.get(targetSocket)?.fogDisabled === true) revealMapStream.sendOrHold(targetSocket, spectatorBroadcast);
          }
          return;
        }
        const tileDeltas = event.tileDeltas.length > 0 ? event.tileDeltas : (fallbackTileDeltasByCommandId.get(event.commandId) ?? []);
        if (!persistedTileDeltaCommandIds.has(event.commandId)) {
          persistedTileDeltaCommandIds.add(event.commandId);
          if (persistedTileDeltaCommandIds.size > persistedTileDeltaCommandIdsMaxEntries) {
            const entriesToDrop = persistedTileDeltaCommandIds.size - Math.floor(persistedTileDeltaCommandIdsMaxEntries / 2);
            let dropped = 0;
            for (const id of persistedTileDeltaCommandIds) {
              if (dropped >= entriesToDrop) break;
              persistedTileDeltaCommandIds.delete(id);
              dropped += 1;
            }
          }
          fallbackTileDeltasByCommandId.delete(event.commandId);
          void commandStore.get(event.commandId).then((command) => {
            if (!command) return;
            if (command.type === "ATTACK" || command.type === "EXPAND") return;
            void commandStore.markResolved(event.commandId, Date.now()).catch((error) =>
              app.log.error({ err: error, commandId: event.commandId }, "failed to persist resolved non-frontier command")
            );
          });
        }
        const playerId = event.playerId;
        // sockets === playerSubscriptions.socketsForPlayer(playerId) (assigned at line 899),
        // so every entry already belongs to this player; no need to re-filter.
        const playerSockets = sockets;
        playerSubscriptions.updateSnapshot(playerId, (snapshot) => applyTileDeltasToSnapshot(snapshot, tileDeltas));
        syncGatewaySnapshotMetricsFromCache(playerId);
        const tileDeltaBroadcast = preSerializeBroadcast({
          type: "TILE_DELTA_BATCH",
          commandId: event.commandId,
          tiles: jsonSafeTileDeltaBatch(tileDeltas)
        });
        for (const targetSocket of selectSocketsForTileDeltaBatchByPlayer(playerSockets, (candidate) => sessionsBySocket.get(candidate))) {
          if (sessionsBySocket.get(targetSocket)?.fogDisabled !== true) queueOrSendSessionPayload(targetSocket, tileDeltaBroadcast);
        }
        return;
      }
      for (const socket of selectSocketsForEvent(sockets, event.eventType, (candidate) => sessionsBySocket.get(candidate))) {
        if (event.eventType === "COMMAND_ACCEPTED") {
          void commandStore
            .markAccepted(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist accepted command"));
          queueOrSendSessionPayload(socket, {
            type: "ACTION_ACCEPTED",
            commandId: event.commandId,
            actionType: event.actionType,
            origin: { x: event.originX, y: event.originY },
            target: { x: event.targetX, y: event.targetY },
            resolvesAt: event.resolvesAt, serverNow: Date.now(), ...(event.transitEndsAt !== undefined ? { transitEndsAt: event.transitEndsAt, musterOrigin: { x: event.musterOriginX, y: event.musterOriginY } } : {}) // ADVANCE/MARCH travel-time delay -- EXPAND's only broadcast (no COMBAT_START), so must carry it here or the marching overlay never renders for it
          });
          if (event.actionType !== "EXPAND") {
            queueOrSendSessionPayload(socket, {
              type: "COMBAT_START",
              commandId: event.commandId,
              origin: { x: event.originX, y: event.originY },
              target: { x: event.targetX, y: event.targetY },
              resolvesAt: event.resolvesAt, serverNow: Date.now(),
              ...(event.combatResult ? { result: event.combatResult } : {}), ...(event.transitEndsAt !== undefined ? { transitEndsAt: event.transitEndsAt, musterOrigin: { x: event.musterOriginX, y: event.musterOriginY } } : {}) // ADVANCE/MARCH travel-time delay
            });
          }
          continue;
        }
        if (event.eventType === "COMMAND_REJECTED") {
          // Per-player event: only the submitting player's sockets should see
          // the ERROR. selectSocketsForEvent returns all open sockets across
          // all players; without this filter, every connected human receives
          // a console.error for every AI command rejection (and AI workers
          // reject frequently — stale targets, intent latches, cooldowns).
          if (sessionsBySocket.get(socket)?.playerId !== event.playerId || event.commandId.startsWith("territory-auto:") || event.commandId.startsWith(DIPLOMACY_SETTLEMENT_COMMAND_PREFIX)) continue; // 2nd half: drop the sim's own drain rejections too (bypass submitCommand, nothing to self-heal/persist)
          void commandStore
            .markRejected(event.commandId, Date.now(), event.code, event.message)
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist rejected command"));
          queueOrSendSessionPayload(socket, {
            type: "ERROR",
            commandId: event.commandId,
            code: event.code,
            message: event.message
          });
          // Self-heal: ATTACK_TARGET_INVALID / EXPAND_TARGET_OWNED rejections
          // mean the client's ownership belief about the target tile was
          // stale. Recover the target coords from the stored command and
          // proactively push a fresh authoritative tile detail so the user
          // doesn't have to manually re-press the tile to clear it (see
          // tile-detail-self-heal.ts for the exact code allowlist). Never let
          // a failure here interfere with the rejection flow above.
          void (async () => {
            try {
              const storedCommand = await commandStore.get(event.commandId);
              if (!storedCommand) return;
              const healTarget = selfHealTargetFromRejection(event.code, storedCommand.payloadJson);
              if (!healTarget) return;
              const healSession = sessionsBySocket.get(socket);
              gatewayMetrics.incrementTileDetailSelfHealTotal();
              recordGatewayEvent("info", "gateway_tile_detail_self_heal", {
                playerId: event.playerId,
                code: event.code,
                x: healTarget.x,
                y: healTarget.y
              });
              pushAuthoritativeTileDetail({
                socket,
                playerId: event.playerId,
                x: healTarget.x,
                y: healTarget.y,
                fogDisabled: healSession?.fogDisabled === true,
                snapshotForPlayer: (id) => playerSubscriptions.snapshotForPlayer(id),
                fetchTileDetailFromSim,
                simulationConnected: simulationHealth.connected,
                sendJson,
                recordGatewayEvent,
                sendErrorsOnMiss: false
              });
            } catch (error) {
              recordGatewayEvent("warn", "gateway_tile_detail_self_heal_failed", {
                playerId: event.playerId,
                commandId: event.commandId,
                code: event.code,
                error: error instanceof Error ? error.message : String(error)
              });
            }
          })();
          continue;
        }
        if (event.eventType === "COMMAND_RESOLVED") {
          void commandStore
            .markResolved(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist resolved command"));
          continue;
        }
        if (event.eventType === "COMBAT_CANCELLED") {
          void commandStore
            .markResolved(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist cancelled command"));
          for (const cancelledCommandId of event.cancelledCommandIds ?? []) {
            if (cancelledCommandId === event.commandId) continue;
            void commandStore
              .markResolved(cancelledCommandId, Date.now())
              .catch((error) =>
                app.log.error({ err: error, commandId: cancelledCommandId }, "failed to persist cancelled frontier command")
              );
          }
          queueOrSendSessionPayload(socket, {
            type: "COMBAT_CANCELLED",
            commandId: event.commandId,
            count: event.count
          });
          continue;
        }
        if (event.eventType === "COLLECT_RESULT") {
          void commandStore
            .markResolved(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist collect result"));
          queueOrSendSessionPayload(socket, {
            type: "COLLECT_RESULT",
            mode: event.mode,
            ...(typeof event.x === "number" ? { x: event.x } : {}),
            ...(typeof event.y === "number" ? { y: event.y } : {}),
            tiles: event.tiles,
            gold: event.gold,
            strategic: event.strategic
          });
          continue;
        }
        if (event.eventType === "TECH_UPDATE") {
          void commandStore
            .markResolved(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist tech update"));
          queueOrSendSessionPayload(socket, {
            type: "TECH_UPDATE",
            ...event.payload
          });
          continue;
        }
        if (event.eventType === "DOMAIN_UPDATE") {
          void commandStore
            .markResolved(event.commandId, Date.now())
            .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist domain update"));
          queueOrSendSessionPayload(socket, {
            type: "DOMAIN_UPDATE",
            ...event.payload
          });
          continue;
        }
        if (event.eventType === "PLAYER_MESSAGE") {
          if (event.messageType === "SOCIAL_STATE_SYNCED") {
            continue;
          }
          // ATTACK_ALERT-like messages are acceptance-time side-events addressed
          // to the defender; they share the caster's commandId so they live in
          // the same replay bucket, but must NOT close the caster's recovery
          // slot — only the real COMBAT_RESOLVED/COMMAND_RESOLVED should do that.
          if (!isAttackAlertLikeMessage(event.messageType)) {
            void commandStore
              .markResolved(event.commandId, Date.now())
              .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist player message"));
          }
          queueOrSendSessionPayload(socket, event.payload);
          continue;
        }
        if (event.attackerWon) {
          fallbackTileDeltasByCommandId.set(event.commandId, [
            { x: event.targetX, y: event.targetY, ownerId: event.playerId, ownershipState: "FRONTIER" }
          ]);
        } else {
          fallbackTileDeltasByCommandId.delete(event.commandId);
        }
        void commandStore
          .markResolved(event.commandId, Date.now())
          .catch((error) => app.log.error({ err: error, commandId: event.commandId }, "failed to persist resolved command"));
        if (event.actionType === "EXPAND" && event.attackerWon) {
          queueOrSendSessionPayload(socket, {
            type: "FRONTIER_RESULT",
            commandId: event.commandId,
            actionType: event.actionType,
            origin: { x: event.originX, y: event.originY },
            target: { x: event.targetX, y: event.targetY }
          });
          continue;
        }
        sendCombatResolvedPayload(event, sessionsBySocket.get(socket)?.playerId, (payload) => queueOrSendSessionPayload(socket, payload));
      }
    };
  const eventStreamReconnectBaseMs = Math.max(250, Number(process.env.GATEWAY_SIMULATION_EVENT_STREAM_RECONNECT_BASE_MS ?? 1_000));
  const eventStreamReconnectMaxMs = Math.max(eventStreamReconnectBaseMs, Number(process.env.GATEWAY_SIMULATION_EVENT_STREAM_RECONNECT_MAX_MS ?? 30_000));
  let eventStreamReconnectAttempt = 0;
  let eventStreamReconnectTimer: ReturnType<typeof setTimeout> | undefined;
  let eventStreamCancel: (() => void) | undefined;
  let eventStreamShuttingDown = false;
  const connectEventStream = (): void => {
    if (eventStreamShuttingDown) return;
    eventStreamCancel = simulationClient.streamEvents(
      (event: SimulationClientEvent) => {
        diplomacySocket.observeSimulationEvent(event); // deal-settlement verdicts (diplomacy-settlement.ts)
        const enqueuedAt = slowGatewaySimEventWarnMs > 0 ? Date.now() : 0;
        const chainDepthAtEnqueue = simulationEventChainPending;
        simulationEventChainPending += 1;
        simulationEventChain = simulationEventChain
          .then(async () => {
            if (slowGatewaySimEventWarnMs <= 0) {
              await processSimulationEvent(event);
              return;
            }
            const startedAt = Date.now();
            const waitMs = startedAt - enqueuedAt;
            try {
              await processSimulationEvent(event);
            } finally {
              const runMs = Date.now() - startedAt;
              if (runMs >= slowGatewaySimEventWarnMs || waitMs >= slowGatewaySimEventWarnMs) {
                recordGatewayEvent("warn", "gateway_sim_event_handler_slow", {
                  commandId: event.commandId,
                  playerId: event.playerId,
                  eventType: event.eventType,
                  runMs,
                  waitMs,
                  chainDepthAtEnqueue,
                  ...("tileDeltas" in event && Array.isArray(event.tileDeltas) ? { tileDeltaCount: event.tileDeltas.length } : {})
                });
              }
            }
          })
          .catch((error) => {
            app.log.error({ err: error, commandId: event.commandId, playerId: event.playerId, eventType: event.eventType }, "simulation event processing failed");
          })
          .finally(() => {
            simulationEventChainPending -= 1;
          });
      },
      {
        onConnect() {
          eventStreamReconnectAttempt = 0;
          markSimulationEventStreamConnected();
        },
        onDisconnect(error) {
          markSimulationEventStreamDisconnected(error ?? new Error("simulation event stream disconnected"));
          recordGatewayEvent("warn", "simulation_event_stream_disconnected", {
            message: error instanceof Error ? error.message : String(error),
            reconnectAttempt: eventStreamReconnectAttempt + 1
          });
          app.log.warn({ err: error }, "simulation event stream disconnected; retrying");
          if (eventStreamShuttingDown) return;
          if (eventStreamReconnectTimer !== undefined) return;
          eventStreamReconnectAttempt += 1;
          const delayMs = Math.min(eventStreamReconnectMaxMs, eventStreamReconnectBaseMs * 2 ** Math.min(5, eventStreamReconnectAttempt - 1));
          eventStreamReconnectTimer = setTimeout(() => {
            eventStreamReconnectTimer = undefined;
            connectEventStream();
          }, delayMs);
        },
        onUnknownEvent(eventType) {
          recordGatewayEvent("warn", "simulation_event_stream_unknown_type", { eventType });
          app.log.warn({ eventType }, "dropped simulation event with unrecognized event_type");
        }
      }
    );
  };
  connectEventStream();
  const stopSimulationStream = (): void => {
    eventStreamShuttingDown = true;
    if (eventStreamReconnectTimer) {
      clearTimeout(eventStreamReconnectTimer);
      eventStreamReconnectTimer = undefined;
    }
    eventStreamCancel?.();
    eventStreamCancel = undefined;
  };
  void refreshSimulationHealth();
  playerFunnel.start();
  simulationHealthTimer = setInterval(() => {
    void refreshSimulationHealth();
  }, 2_000);
  const aiDiplomacyTimer = startRecurringTask(() => void diplomacySocket.tickProactive(), 15_000, { runImmediately: false });
  const allianceBreakFinalize = startRecurringTask(() => diplomacySocket.runAllianceMaintenance(), 60_000), truceExpirySync = startRecurringTask(() => void syncExpiredTruces(), 60_000);
  // No clock restarts a season: the next Sector Contest starts once enough Houses
  // commit, or an admin force-starts it (next-contest.ts). Defense Campaign
  // auto-scheduling is not wired to this path.
  const pendingSeasonNotifyTimer = startPendingSeasonNotifyTimer({ getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), notifySeasonStarted, onError: (error) => app.log.error({ err: error }, "pending season notify tick failed") });
  const nextContestTimer = startNextContestTimer(nextContest, { onError: (error) => app.log.error({ err: error }, "next contest start check failed") });
  const databaseKeepAlive = startDatabaseKeepAlive({
    nextClientSeqForPlayer: (playerId) => commandStore.nextClientSeqForPlayer(playerId),
    recordGatewayEvent
  });
  gatewayEventLoopTimer = setInterval(() => {
    const now = Date.now();
    const lagMs = Math.max(0, now - expectedEventLoopTickAt);
    gatewayEventLoopWindowMaxMs = Math.max(gatewayEventLoopWindowMaxMs, lagMs);
    gatewayMetrics.observeGatewayEventLoopDelayMs(lagMs);
    expectedEventLoopTickAt = now + 100;
  }, 100);
  gatewayMetricsTimer = setInterval(() => {
    gatewayMetrics.setGatewayEventLoopMaxMs(gatewayEventLoopWindowMaxMs);
    gatewayEventLoopWindowMaxMs = 0;
    gatewayMetrics.setGatewayWsSessions(playerSubscriptions.allSockets().size);
    gatewayMetrics.setGatewayBackendConnected(simulationHealth.connected);
    gatewayMetrics.setGatewayCpuPercent(sampleCpuPercent());
    const memory = process.memoryUsage();
    gatewayMetrics.setGatewayMemoryUsageMb({
      rssMb: memory.rss / (1024 * 1024),
      heapUsedMb: memory.heapUsed / (1024 * 1024),
      heapTotalMb: memory.heapTotal / (1024 * 1024)
    });
    if (pendingGcDurationsMs.length > 0) {
      for (const durationMs of pendingGcDurationsMs.splice(0)) {
        gatewayMetrics.observeGatewayGcPauseMs(durationMs);
      }
    }
    sweepStalePendingInputToState(pendingInputToStateByCommandId, Date.now() - 120_000);
    sweepExpiredCacheEntries(authBindingCache, Date.now());
    sweepProfileCache(Date.now());
    refreshGatewaySnapshotCacheMetrics();
    const now = Date.now();
    if (activityCalibrationStore && !activityCalibrationPersistInFlight && now - lastActivityCalibrationPersistedAt >= 15_000) {
      activityCalibrationPersistInFlight = true;
      lastActivityCalibrationPersistedAt = now;
      void activityCalibrationStore.save(gatewayMetrics.exportActivityCalibrationState())
        .catch((error: unknown) => app.log.warn({ err: error }, "activity calibration persistence failed"))
        .finally(() => { activityCalibrationPersistInFlight = false; });
    }
    if (gatewayMetricsLogIntervalMs > 0 && now - lastGatewayMetricsLogAt >= gatewayMetricsLogIntervalMs) {
      lastGatewayMetricsLogAt = now;
      const sample = gatewayMetrics.snapshot();
      app.log.info(
        {
          gateway_event_loop_max_ms: sample.gatewayEventLoopMaxMs,
          gateway_event_loop_delay_ms: sample.gatewayEventLoopDelayMs,
          gateway_ws_sessions: sample.gatewayWsSessions,
          gateway_backend_connected: sample.gatewayBackendConnected,
          gateway_cpu_percent: sample.gatewayCpuPercent,
          gateway_rss_mb: sample.gatewayRssMb,
          gateway_heap_used_mb: sample.gatewayHeapUsedMb,
          gateway_heap_total_mb: sample.gatewayHeapTotalMb,
          gateway_gc_pause_ms: sample.gatewayGcPauseMs,
          gateway_input_to_state_update_latency_ms: sample.gatewayInputToStateUpdateLatencyMs,
          gateway_command_submit_latency_ms: sample.gatewayCommandSubmitLatencyMs,
          gateway_sim_rpc_latency_ms: sample.gatewaySimRpcLatencyMs,
          gateway_snapshot_tile_count: sample.gatewaySnapshotTileCount,
          gateway_snapshot_json_bytes: sample.gatewaySnapshotJsonBytes,
          gateway_snapshot_tiles_json_bytes: sample.gatewaySnapshotTilesJsonBytes,
          gateway_snapshot_cache_entries: sample.gatewaySnapshotCacheEntries,
          gateway_snapshot_cache_bytes: sample.gatewaySnapshotCacheBytes,
          gateway_snapshot_recent: sample.gatewaySnapshotRecent
        },
        "gateway metrics sample"
      );
    }
  }, 1_000);

  const slackAlertLatencyPoll = startSlackAlertLatencyPoll({
    getSlackAlerter: () => slackAlerter,
    snapshotMetrics: () => gatewayMetrics.snapshot(),
    startupStartedAt
  });

  app.addHook("onClose", async () => {
    if (simulationHealthTimer) clearInterval(simulationHealthTimer);
    aiDiplomacyTimer.stop(); diplomacySocket.stopProactive(); diplomacySocket.flushAiDiplomacyMemory();
    allianceBreakFinalize.stop(); truceExpirySync.stop(); pendingSeasonNotifyTimer.stop(); nextContestTimer.stop(); stopGalaxyCycleScheduler(); stopGalaxySenateScheduler(); stopGalaxyFleetScheduler(); stopGalaxyDukeScheduler();
    if (gatewayMetricsTimer) clearInterval(gatewayMetricsTimer);
    if (gatewayEventLoopTimer) clearInterval(gatewayEventLoopTimer);
    simBacklogStatusPoller?.stop(); slackAlertLatencyPoll.stop();
    databaseKeepAlive.stop();
    playerFunnel.stop();
    if (activityCalibrationStore) {
      try {
        await activityCalibrationStore.save(gatewayMetrics.exportActivityCalibrationState());
      } catch (error) {
        app.log.warn({ err: error }, "final activity calibration persistence failed");
      }
    }
    gcObserver?.disconnect(); wsHeartbeat.stop(); stopSimulationStream();
  });

  app.register(async (instance) => {
    instance.get("/ws", { websocket: true }, (socket, request) => {
      const requestUrl = new URL(request.raw.url ?? "/ws", "http://localhost");
      const channel = requestUrl.searchParams.get("channel") === "bulk" ? "bulk" : "control";
      const session: SocketSession = {
        sessionId: crypto.randomUUID(),
        nextClientSeq: 1,
        // See GatewaySocketSession's doc comment (frontier-submit.ts) — kept
        // disjoint from nextClientSeq's range so server-assigned seqs (for
        // commands like WAYPOINT_ENQUEUE that never carry a client clientSeq)
        // can't collide with a value the client independently mints.
        nextServerAssignedClientSeq: -Date.now(),
        initSent: channel === "bulk",
        pendingPayloads: [],
        channel,
        canToggleFog: false,
        fogDisabled: false, authInProgress: false
      };
      sessionsBySocket.set(socket, session); wsHeartbeat.registerSocket(socket);

      socket.on("message", async (buffer) => {
        let messageType: string | undefined;
        try {
          let parsedJson: unknown;
          try {
            parsedJson = upgradeLegacyStructureNames(JSON.parse(buffer.toString()) as unknown); // old bundles send pre-rename structure ids
          } catch {
            sendJson(socket, { type: "ERROR", code: "BAD_JSON", message: "invalid JSON payload" });
            return;
          }
          const parsed = ClientMessageSchema.safeParse(parsedJson);
          if (!parsed.success) {
            sendJson(socket, { type: "ERROR", code: "BAD_MSG", message: parsed.error.message });
            return;
          }

          const message = parsed.data;
          messageType = message.type;
          if ((message.type === "ATTACK" || message.type === "EXPAND") && session.playerId && typeof message.commandId === "string") {
            recordGatewayEvent("info", "gateway_frontier_received", { commandId: message.commandId, clientSeq: message.clientSeq, playerId: session.playerId, actionType: message.type });
          }
          if (message.type === "AUTH") {
            if (!claimAuthSlot(session, channel, recordGatewayEvent)) return;
            try { recordGatewayEvent("info", "gateway_auth", { channel });
            const loginCorrelationId = crypto.randomUUID();
            const authTrace = slowLoginAlerter.begin(channel, loginCorrelationId);
            const loginTracer = createRequestTracer({
              kind: "login",
              correlationId: loginCorrelationId,
              extra: { channel }
            });
            if (!simulationHealth.connected) {
              authTrace.startStep("ensure_simulation_ready");
              await ensureSimulationReadyForAuth();
              authTrace.endStep("ensure_simulation_ready", simulationHealth.connected);
              if (!simulationHealth.connected) {
                sendJson(socket, buildServerStartingErrorPayload(simulationHealth));
                authTrace.complete("rejected", "SERVER_STARTING");
                return;
              }
            }
            loginPhase.notify(socket, "Connecting...", "Connecting to the game simulation.");
            const login = await resolveLogin(message.token, message.sectorTicket);
            if ("error" in login) {
              recordGatewayEvent("warn", login.error.code === "AUTH_FAIL" ? "gateway_auth_rejected_unmapped_token" : "gateway_auth_rejected_sector_ticket", {
                channel
              });
              sendJson(socket, login.error);
              authTrace.complete("rejected", login.error.code);
              return;
            }
            const resolvedPlayerIdentity = login.identity;
            loginPhase.notify(socket, "Verifying identity...", "Your Google session is being verified.");
            let playerIdentity = { ...resolvedPlayerIdentity };
            let authBindingSource: ResolvedGatewayAuthBinding["bindingSource"] | undefined;
            authTrace.setPlayerId(playerIdentity.playerId);
            loginTracer.stage("auth_identity_resolved", { playerId: playerIdentity.playerId });
            if (resolvedPlayerIdentity.authUid) {
              authTrace.startStep("reconcile_auth_binding");
              try {
                const reconciledIdentity = await cachedReconcileGatewayAuthBinding(resolvedPlayerIdentity);
                playerIdentity = { ...reconciledIdentity };
                authBindingSource = reconciledIdentity.bindingSource;
                if (reconciledIdentity.playerId !== resolvedPlayerIdentity.playerId) {
                  recordGatewayEvent("warn", "gateway_auth_binding_override", {
                    channel,
                    authUid: resolvedPlayerIdentity.authUid,
                    requestedPlayerId: resolvedPlayerIdentity.playerId,
                    boundPlayerId: reconciledIdentity.playerId,
                    bindingSource: reconciledIdentity.bindingSource
                  });
                } else {
                  recordGatewayEvent("info", "gateway_auth_binding_confirmed", {
                    channel,
                    authUid: resolvedPlayerIdentity.authUid,
                    playerId: reconciledIdentity.playerId,
                    bindingSource: reconciledIdentity.bindingSource
                  });
                }
              } catch (error) {
                recordGatewayEvent("error", "gateway_auth_binding_failed", {
                  channel,
                  authUid: resolvedPlayerIdentity.authUid,
                  error: error instanceof Error ? error.message : String(error)
                });
              } finally {
                authTrace.endStep("reconcile_auth_binding");
              }
            }
            authTrace.setPlayerId(playerIdentity.playerId);
            const previousPlayerId = session.playerId;
            session.playerId = playerIdentity.playerId;
            session.isGuest = playerIdentity.isGuest === true;
            playerFunnel.onSocketAuthenticated(session.sessionId, playerIdentity.playerId, authBindingSource);
            session.canToggleFog = canToggleFogForEmail(playerIdentity.authEmail, options.adminEmail);
            session.canForceSeasonStart = session.canToggleFog && playerIdentity.authEmailVerified === true;
            // Always start a new auth with fog ON — fog admins must explicitly re-toggle
            // SET_FOG_DISABLED each login (the client also clears its persisted reveal
            // preference on Firebase sign-in so it does not auto-resend the toggle).
            const wasRevealed = session.fogDisabled;
            session.fogDisabled = false;
            if (wasRevealed && previousPlayerId) syncSpectating(previousPlayerId); // the account this socket was revealed for
            loginTracer.stage("profile_get_start");
            authTrace.startStep("profile_get");
            if (session.isGuest) await provisionGuest(playerIdentity.playerId); // guests get a name and colour here instead of the setup step
            const persistedProfile = await cachedProfileGet(playerIdentity.playerId);
            authTrace.endStep("profile_get");
            loginTracer.stage("profile_get_end");
            loginPhase.notify(socket, "Loading your profile...", "Your account binding and profile are loaded.");
            if (persistedProfile) {
              profileOverrides.upsert(playerIdentity.playerId, {
                ...(persistedProfile.name ? { name: persistedProfile.name } : {}),
                ...(persistedProfile.tileColor ? { tileColor: persistedProfile.tileColor } : {}),
                ...(typeof persistedProfile.profileComplete === "boolean"
                  ? { profileComplete: persistedProfile.profileComplete }
                  : {})
              });
            }
            socialState.registerPlayer(
              playerIdentity.playerId,
              socialRegistrationNameFor(playerIdentity.playerId, persistedProfile?.name ?? playerIdentity.playerName)
            );
            // Admission gate covers PreparePlayer + subscribePlayer as one unit, and
            // runs BEFORE the rally-code reservation below: if the socket closes while
            // queued here, we return before ever reserving a rally code, so there is
            // nothing to leak. Reserving first and gating after would let a queued-out
            // socket leak its rally reservation.
            authTrace.startStep("bootstrap_admission");
            const admission = await admitBootstrap(playerIdentity.playerId, channel, socket, {
              bootstrapsInFlight: () => bootstrapsInFlight,
              incrementBootstrapsInFlight: () => { bootstrapsInFlight += 1; },
              decrementBootstrapsInFlight: () => { bootstrapsInFlight -= 1; },
              maxConcurrentBootstraps,
              minBootstrapIntervalMs,
              lastBootstrapAtByPlayerId,
              maxLoginQueueSize,
              loginQueue,
              gatewayMetrics,
              recordGatewayEvent,
              sendJson
            });
            authTrace.endStep("bootstrap_admission", admission.granted);
            if (!admission.granted) {
              authTrace.complete("rejected", admission.reason === "rate" || admission.reason === "queue_full" ? "bootstrap_admission" : "queue_socket_closed");
              return;
            }
            let bootstrapInitialState; let needsSeasonJoin = false; let seasonPending = false; let seasonPendingScheduledStartAt: number | undefined; let seasonStartedAt: number | undefined; let seasonPendingRoster: SeasonLobbyUpdatePayload | undefined;
            try {
            let rallyAnchor: { x: number; y: number; island?: string } | undefined;
            let acceptedRallyCode: string | undefined;
            if (message.rallyCode) {
              const rallyReservation = await reserveRallyLinkForAuth(message.rallyCode, channel, {
                rallyLinkStore,
                activeOwnerAnchor: activeRallyAnchorForOwner,
                seasonIsActive: rallySeasonIsActive
              });
              if (rallyReservation.accepted) {
                acceptedRallyCode = rallyReservation.code;
                rallyAnchor = rallyReservation.anchor;
              }
              recordGatewayEvent(rallyReservation.accepted ? "info" : channel === "control" ? "warn" : "info", "gateway_auth_rally_link", {
                playerId: playerIdentity.playerId,
                channel,
                rallyCode: message.rallyCode,
                accepted: rallyReservation.accepted
              });
            }
            session.rallyAnchor = rallyAnchor; // for a later JOIN_SEASON, since PreparePlayer above won't have spawned an unjoined player
            const prepareStartedAt = Date.now();
            loginTracer.stage("prepare_player_start");
            authTrace.startStep("prepare_player");
            try {
              recordGatewayEvent("info", "gateway_auth_prepare_started", {
                playerId: playerIdentity.playerId,
                channel
              });
              loginPhase.notify(socket, "Preparing your empire...", "Connecting to the simulation backend.");
              const prepareResult = await retrySimulationRpc( // login only prepares; explicit join happens via JOIN_SEASON
                "gateway prepare player",
                () => simulationClient.preparePlayer(playerIdentity.playerId, rallyAnchor, { isGuest: session.isGuest === true }),
                simulationPrepareTimeoutMs,
                (error, attempt) => {
                  recordGatewayEvent("warn", "gateway_auth_prepare_retry", {
                    playerId: playerIdentity.playerId,
                    channel,
                    attempt,
                    error: error instanceof Error ? error.message : String(error)
                  });
                  loginPhase.notify(socket, "Preparing your empire...", `Retrying with the simulation backend (attempt ${attempt})...`);
                }
              );
              if (acceptedRallyCode && !prepareResult.spawned) { await rallyLinkStore.releaseUse(acceptedRallyCode); acceptedRallyCode = undefined; }
              if (prepareResult.spawned) playerFunnel.onSpawned(playerIdentity.playerId);
              if (prepareResult.full) { recordGatewayEvent("info", "gateway_auth_prepare_season_full", { playerId: playerIdentity.playerId, channel, prepareDurationMs: Date.now() - prepareStartedAt }); sendJson(socket, seasonFullErrorPayload()); authTrace.endStep("prepare_player", false); authTrace.complete("rejected", "season_full"); return; }
              needsSeasonJoin = prepareResult.joined === false; seasonStartedAt = prepareResult.seasonStartedAt; if (prepareResult.pending) { seasonPending = true; seasonPendingScheduledStartAt = prepareResult.scheduledStartAt; seasonPendingRoster = await handlePrepareResultSeasonPending(playerIdentity.playerId, { checkIntoLobby: seasonLobby.checkIntoLobby, broadcastLobbyUpdate: seasonLobby.broadcastLobbyUpdate, rosterEntries: () => seasonLobby.roster.entries() }); } const prepareDurationMs = Date.now() - prepareStartedAt;
              recordGatewayEvent(
                prepareResult.spawned || prepareDurationMs >= 250 ? "warn" : "info",
                "gateway_auth_prepare_ready",
                {
                  playerId: playerIdentity.playerId,
                  channel,
                  prepareDurationMs,
                  spawned: prepareResult.spawned
                }
              );
              markSimulationReady();
              authTrace.endStep("prepare_player");
              loginTracer.stage("prepare_player_end", { spawned: prepareResult.spawned });
              loginPhase.notify(socket, "Preparing your empire...", "Empire prepared. Loading your world state...");
            } catch (error) {
              loginTracer.stage("prepare_player_failed", { error: error instanceof Error ? error.message : String(error) });
              recordGatewayEvent("error", "gateway_auth_prepare_failed", {
                playerId: playerIdentity.playerId,
                channel,
                prepareDurationMs: Date.now() - prepareStartedAt,
                error: error instanceof Error ? error.message : String(error)
              });
              sendJson(socket, buildServerStartingErrorPayload(simulationHealth));
              if (acceptedRallyCode) await rallyLinkStore.releaseUse(acceptedRallyCode);
              authTrace.endStep("prepare_player", false);
              authTrace.complete("rejected", "prepare_failed");
              return;
            }
            loginTracer.stage("bootstrap_subscribe_start");
            authTrace.startStep("bootstrap_subscribe");
            try {
              bootstrapInitialState = await retrySimulationRpc(
                "gateway bootstrap player",
                () => simulationClient.subscribePlayer(
                  playerIdentity.playerId,
                  JSON.stringify({ mode: "bootstrap-only", emitBootstrapEvent: false, trigger: "gateway_auth_bootstrap" })
                ),
                simulationSubscribeTimeoutMs,
                (error, attempt) => {
                  recordGatewayEvent("warn", "gateway_auth_bootstrap_retry", {
                    playerId: playerIdentity.playerId,
                    channel,
                    attempt,
                    error: error instanceof Error ? error.message : String(error)
                  });
                  loginPhase.notify(socket, "Loading your world state...", `Retrying with the simulation backend (attempt ${attempt})...`);
                }
              );
              markSimulationReady();
              authTrace.endStep("bootstrap_subscribe");
              loginTracer.stage("bootstrap_subscribe_end", { tileCount: bootstrapInitialState?.tiles.length ?? 0 });
              loginPhase.notify(socket, "Syncing empire...", "Your world state loaded. Joining the simulation...");
              if (bootstrapInitialState) {
                recordGatewayEvent("info", "gateway_auth_bootstrap_ready", {
                  playerId: playerIdentity.playerId,
                  channel,
                  authoritativeTileCount: bootstrapInitialState.tiles.length,
                  hasPlayerPayload: Boolean(bootstrapInitialState.player),
                  worldStatusPresent: Boolean(bootstrapInitialState.worldStatus)
                });
              }
            } catch (error) {
              recordGatewayEvent("error", "gateway_auth_bootstrap_failed", {
                playerId: playerIdentity.playerId,
                channel,
                error: error instanceof Error ? error.message : String(error)
              });
              sendJson(socket, buildServerStartingErrorPayload(simulationHealth));
              authTrace.endStep("bootstrap_subscribe", false);
              authTrace.complete("rejected", "bootstrap_failed");
              return;
            }
            } finally {
              // Releases the admission slot taken above, on every exit path from this
              // block: prepare success, prepare failure (early return), subscribe
              // success, subscribe failure (early return), or any thrown error.
              admission.release();
            }
            // Client gave up during the multi-second bootstrap subscribe: socket is closed and its
            // close handler already no-op'd (nothing attached yet). Attaching now leaks a dead socket
            // into the subscriber set — every future broadcast fans out to one more zombie per abandoned
            // login. (A close AFTER attach is self-healed by removeSocket + subscribeOnce's hasSockets guard.)
            if (!(await allowAccountSession(playerIdentity.authUid, authBindingStore, socket))) return;
            if (socket.readyState !== socket.OPEN) {
              gatewayMetrics.incrementLoginAbandonedBeforeAttachTotal();
              recordGatewayEvent("warn", "gateway_auth_abandoned_before_attach", { playerId: playerIdentity.playerId, channel });
              authTrace.complete("rejected", "abandoned_before_attach");
              return;
            }
            playerSubscriptions.attachSocket(playerIdentity.playerId, socket);
            // Bulk: identity + attachSocket suffices; skip heavy pipeline.
            if (channel === "bulk") { loginTracer.done({ outcome: "init_sent", channel: "non_control" }); authTrace.complete("init_sent", "non_control_channel"); return; }
            if (bootstrapInitialState) {
              seedBootstrapSnapshotWithDiagnostics(
                { playerSubscriptions, seededPlayerIds, recordAuthStepTiming: recordGatewayAuthStepTiming, recordSnapshotDiagnostics: recordGatewaySnapshotDiagnostics },
                playerIdentity.playerId,
                channel,
                bootstrapInitialState
              );
            }
            loginTracer.stage("live_subscribe_start");
            authTrace.startStep("live_subscribe");
            // Fire the first update immediately -- startHeartbeat's setInterval doesn't
            // tick until 1s in, which otherwise leaves the prior bootstrap_subscribe message stuck.
            const { title: liveSubscribeTitle, detail: liveSubscribeDetail } = computeLiveSubscribeMessage(0);
            loginPhase.notify(socket, liveSubscribeTitle, liveSubscribeDetail);
            const loginProgressInterval = loginPhase.startHeartbeat(socket, computeLiveSubscribeMessage);
            const liveSubscribeStartedAt = Date.now();
            try {
              const subscribedSnapshot = await retrySimulationRpc(
                "gateway live subscribe player",
                () => playerSubscriptions.ensureSubscribed(playerIdentity.playerId),
                simulationSubscribeTimeoutMs,
                (error, attempt) => {
                  recordGatewayEvent("warn", "gateway_auth_subscribe_retry", {
                    playerId: playerIdentity.playerId,
                    channel,
                    attempt,
                    error: error instanceof Error ? error.message : String(error)
                  });
                }
              );
              if (subscribedSnapshot && subscribedSnapshot.tiles.length === 0 && bootstrapInitialState && bootstrapInitialState.tiles.length > 0) {
                subscribedSnapshot.tiles = bootstrapInitialState.tiles;
              }
              // Every OTHER auth step here gets a recordGatewayAuthStepTiming slow-step
              // warning, but this one -- the SubscribePlayer RPC driving the sim's
              // per-player visible-state export, which yields dozens of times for a
              // large empire (runtime-visible-state.ts) and previously caused a "26s
              // login regression" (event-loop-yield.ts) with no server-side log trail
              // once the ~9min Fly log buffer rolled past it -- didn't. Log it too.
              recordGatewayAuthStepTiming("live_subscribe", Date.now() - liveSubscribeStartedAt, {
                playerId: playerIdentity.playerId,
                channel,
                tileCount: subscribedSnapshot?.tiles?.length ?? 0
              });
              markSimulationReady();
              authTrace.endStep("live_subscribe");
              loginTracer.stage("live_subscribe_end");
              // ensureSubscribed skips the SubscribePlayer RPC (and so the sim's reach / Aether shield push) when this player already has a socket -- replay the latest ones instead.
              if (playerMessageReplay.replayTo(playerIdentity.playerId, socket, queueOrSendSessionPayload)) gatewayMetrics.incrementReachReplaySentTotal();
            } catch (error) {
              loginTracer.stage("live_subscribe_failed", { error: error instanceof Error ? error.message : String(error) });
              recordGatewayEvent("error", "gateway_auth_subscribe_failed", {
                playerId: playerIdentity.playerId,
                channel,
                error: error instanceof Error ? error.message : String(error)
              });
              await playerSubscriptions.removeSocket(playerIdentity.playerId, socket).catch((removeError) => {
                app.log.error({ err: removeError, playerId: playerIdentity.playerId }, "failed to rollback player subscription after auth subscribe failure");
              });
              evictSeededPlayerId(playerIdentity.playerId); sendJson(socket, buildServerStartingErrorPayload(simulationHealth));
              authTrace.endStep("live_subscribe", false);
              authTrace.complete("rejected", "live_subscribe_failed");
              return;
            } finally {
              clearInterval(loginProgressInterval);
            }
            // This stretch (resolve_initial_state -> hydrate -> build_init ->
            // build_taken_color_set -> stringify_init) is labeled per real sub-step below.
            const finalizeStage = createFinalizeStageTracker((title, detail) => loginPhase.notify(socket, title, detail));
            const finalizeProgressInterval = loginPhase.startHeartbeat(socket, finalizeStage.computeMessage);
            // finalizeProgressInterval must always be cleared, including if any await
            // below throws (resolveInitialState/hydrate/buildInitMessage/buildTakenColorSet
            // are not guarded individually) — an uncaught rejection here is caught by the
            // outer socket.on("message") try/catch, which has no reference to this timer,
            // Without this try/finally, the interval fires LOGIN_PHASE every second forever.
            try {
              const resolveInitialStateStartedAt = Date.now();
              let initialState = resolveInitialState({
                playerId: playerIdentity.playerId,
                authoritativeSnapshot: bootstrapInitialState,
                cachedSnapshot: playerSubscriptions.snapshotForPlayer(playerIdentity.playerId),
                simulationSeedProfile,
                allowCachedSnapshotFallback: allowNonAuthoritativeInitialState,
                allowSeedFallback: allowNonAuthoritativeInitialState
              });
              recordGatewayAuthStepTiming("resolve_initial_state", Date.now() - resolveInitialStateStartedAt, {
                playerId: playerIdentity.playerId,
                channel,
                tileCount: initialState?.tiles.length ?? 0
              });
              finalizeStage.setStage("Loading leaderboard profiles.");
              authTrace.startStep("hydrate_leaderboard_profiles");
              await hydrateVisibleLeaderboardProfileOverrides(initialState, profileStore, profileOverrides);
              authTrace.endStep("hydrate_leaderboard_profiles");
              // Refresh only tiles (the field that goes stale during a slow bootstrap_subscribe,
              // causing EXPAND_TARGET_OWNED) from the live subscribe cache -- it never sets
              // includeWorldStatus, so swapping the whole object would blank worldStatus/leaderboard.
              const liveTilesSnapshot = playerSubscriptions.snapshotForPlayer(playerIdentity.playerId);
              if (liveTilesSnapshot) initialState = { ...initialState, tiles: liveTilesSnapshot.tiles };
              finalizeStage.setStage("Assembling your session data.");
              authTrace.startStep("build_init");
              const buildInitMessageStartedAt = Date.now();
              const dukeAuthUids = await resolveDukeAuthUidsBestEffort({ listSeasonArchives: hostedGalaxy.listGalaxyArchives, getCurrentSeasonSummary: () => simulationClient.getCurrentSeasonSummary(), authBindingStore }, INIT_RECOVERY_TIMEOUT_MS, withTimeout);
              const initMessage = await buildInitMessage(
                playerIdentity,
                commandStore,
                initialState,
                simulationSeedProfile,
                legacySnapshotBootstrap,
                profileOverrides,
                socialState, session.canToggleFog, needsSeasonJoin, seasonPending, seasonPendingScheduledStartAt, seasonPendingRoster, dukeAuthUids, accountCosmetics.shownSelectionFor, { ...(seasonStartedAt !== undefined ? { seasonStartedAt } : {}), singleContest: options.hostedSector !== undefined }
              );
              recordGatewayAuthStepTiming("build_init_message", Date.now() - buildInitMessageStartedAt, {
                playerId: playerIdentity.playerId,
                channel,
                tileCount: initMessage.initialState?.tiles?.length ?? 0
              });
              session.nextClientSeq = initMessage.recovery.nextClientSeq;
              // Phase 7: include suggested colour swatches in the init payload
              finalizeStage.setStage("Picking your empire colors.");
              const buildTakenColorSetStartedAt = Date.now();
              const takenColorSet = await buildTakenColorSet(playerIdentity.playerId);
              recordGatewayAuthStepTiming("build_taken_color_set", Date.now() - buildTakenColorSetStartedAt, {
                playerId: playerIdentity.playerId,
                channel
              });
              applyInitColorFields(initMessage.player as Record<string, unknown>, takenColorSet, persistedProfile?.tileColor);
              if ((initMessage.player as { profileNeedsSetup?: boolean }).profileNeedsSetup) (initMessage.player as Record<string, unknown>).suggestedName = suggestDefaultDisplayName(providerDisplayName(playerIdentity), await buildTakenNameSet(playerIdentity.playerId));
              // Hint/tutorial state now lives on the player profile row (see
              // player-profile-store.ts) instead of client-only localStorage --
              // injected the same way suggestedColors is above, rather than
              // threading it through buildGatewayInitPayload's own signature.
              const hintStateProfile = await cachedProfileGet(playerIdentity.playerId); // cached, never profileStore.get: sync node:sqlite on a sim-shared DB blocks the event loop up to busy_timeout (5s) and tripped the 30s watchdog
              applyInitProfileFields(initMessage, hintStateProfile); // hint/guide state, email prefs, Activity seen mark, name/colour change allowance (init-profile-fields.ts)
              Object.assign(initMessage as Record<string, unknown>, nextContest.initFields(playerIdentity.playerId));
              const initInitialTileCount = initMessage.initialState?.tiles?.length ?? 0;
              authTrace.endStep("build_init");
              // Stringify the ~256KB init message off the main thread so the
              // event loop stays free for gRPC acks and healthz during bootstrap.
              finalizeStage.setStage("Packaging your session for delivery.");
              loginTracer.stage("stringify_init_start", { initTileCount: initInitialTileCount });
              authTrace.startStep("stringify_init");
              let initJson: string;
              if (initInitialTileCount <= inlineBootstrapStringifyTileLimit) {
                initJson = JSON.stringify(initMessage);
              } else {
                try {
                  initJson = await gatewayBootstrapStringifier(initMessage);
                } catch (err) {
                  // Worker OOM/crash — respawn is automatic; fall back to inline once.
                  app.log.warn({ err }, "[gateway-stringifier] worker stringify failed, using inline fallback");
                  initJson = JSON.stringify(initMessage);
                }
              }
              authTrace.endStep("stringify_init");
              loginTracer.stage("stringify_init_end", { initJsonBytes: initJson.length });
              if (socket.readyState !== socket.OPEN) {
                // Socket closed while we were stringifying — discard silently.
                authTrace.complete("rejected", "socket_closed_before_init");
                return;
              }
              // initSent must be set only after the init leaves the socket so
              // that payloads arriving during the stringify await stay queued in
              // pendingPayloads rather than racing ahead of the init message.
              loginTracer.stage("send_init_start", { initJsonBytes: initJson.length });
              session.initSent = true;
              recordGatewayEvent(
                initInitialTileCount ? "info" : "warn",
                "gateway_init_sent",
                {
                  playerId: playerIdentity.playerId,
                  channel,
                  initialTileCount: initInitialTileCount,
                  initJsonBytes: initJson.length,
                  playerPayloadPresent: Boolean(initMessage.player),
                  seasonId: initMessage.runtimeIdentity.seasonId,
                  runtimeFingerprint: initMessage.runtimeIdentity.fingerprint,
                  snapshotLabel: initMessage.runtimeIdentity.snapshotLabel ?? "",
                  simulationConnected: simulationHealth.connected,
                  simulationLastError: simulationHealth.lastError ?? ""
                }
              );
              const sendInitStartedAt = Date.now();
              const initFrameCount = sendInitPayload(socket, initJson, message.initChunking === true);
              recordGatewayAuthStepTiming("send_init", Date.now() - sendInitStartedAt, {
                playerId: playerIdentity.playerId,
                channel, initFrameCount,
                initJsonBytes: initJson.length,
                initialTileCount: initInitialTileCount
              });
              const flushPendingStartedAt = Date.now();
              for (const payload of session.pendingPayloads) {
                sendJson(socket, payload);
                recordCommandSocketDelivery("gateway_command_payload_sent", socket, payload);
              }
              recordGatewayAuthStepTiming("flush_pending_payloads", Date.now() - flushPendingStartedAt, {
                playerId: playerIdentity.playerId,
                channel,
                pendingPayloadCount: session.pendingPayloads.length
              });
              session.pendingPayloads = [];
              loginTracer.done({ outcome: "init_sent" });
              authTrace.complete("init_sent");
            } finally {
              clearInterval(finalizeProgressInterval);
            }
            return;
            } finally { releaseAuthSlot(session, "AUTH"); }
          }

          if (!session.playerId) {
            sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" });
            return;
          }

          if (message.type === "ATTACK_PREVIEW") {
            const previewSnapshot = playerSubscriptions.snapshotForPlayer(session.playerId);
            sendJson(socket, await buildAttackPreviewResponse(session.playerId, previewSnapshot, playerSubscriptions.snapshotForPlayer, simulationClient.getPlayerCombatSummary, message));
            return;
          }

          if (message.type === "REQUEST_REVEAL_MAP" || (message.type === "SET_FOG_DISABLED" && message.disabled === true)) {
            handleRevealMapRequest(socket, session);
            return;
          }

          if (message.type === "REQUEST_TILE_DETAIL") {
            const playerId = session.playerId;
            pushAuthoritativeTileDetail({
              socket,
              playerId,
              x: message.x,
              y: message.y,
              fogDisabled: session.fogDisabled,
              snapshotForPlayer: (id) => playerSubscriptions.snapshotForPlayer(id),
              fetchTileDetailFromSim,
              simulationConnected: simulationHealth.connected,
              sendJson,
              recordGatewayEvent,
              sendErrorsOnMiss: true
            });
            return;
          }

          if (message.type === "SET_FOG_DISABLED") {
            recordGatewayEvent("info", "gateway_fog_toggle_received", {
              playerId: session.playerId,
              channel: session.channel,
              requestedFogDisabled: message.disabled === true,
              canToggleFog: session.canToggleFog,
              currentFogDisabled: session.fogDisabled
            });
            if (!session.canToggleFog) {
              recordGatewayEvent("warn", "gateway_fog_toggle_forbidden", {
                playerId: session.playerId,
                channel: session.channel,
                requestedFogDisabled: message.disabled === true
              });
              sendJson(socket, { type: "ERROR", code: "FORBIDDEN", message: "fog toggle unavailable" });
              return;
            }
            const fogDisabled = message.disabled === true;
            const intentGeneration = fogIntent.bump(session.playerId);
            // Sockets read as fogged from now on, not only once the (slow) restore snapshot lands.
            const undoRestore = fogDisabled ? undefined : clearFogDisabledForRestore(playerSubscriptions.socketsForPlayer(session.playerId), (s) => sessionsBySocket.get(s));
            try {
              await refreshPlayerFogSnapshot(session.playerId, fogDisabled, {
                includeFogUpdate: true,
                reason: "fog_toggle",
                commandId: `fog:${session.playerId}:${Date.now()}`,
                intentGeneration
              });
            } catch (error) {
              // Clients never got FOG_UPDATE false; keep the server agreeing they are still revealed.
              if (undoRestore && fogIntent.isCurrent(session.playerId, intentGeneration)) { undoRestore(); syncSpectating(session.playerId); }
              sendJson(socket, { type: "ERROR", code: "SIMULATION_UNAVAILABLE", message: "fog toggle temporarily unavailable" });
            }
            return;
          }

          if (message.type === "START_NEW_SEASON") {
            await handleStartNewSeasonMessage({
              playerId: session.playerId, isGuest: session.isGuest === true, isAdmin: session.canForceSeasonStart === true, force: message.force === true, nextContest, recordGatewayEvent,
              sendError: (code, text) => sendJson(socket, { type: "ERROR", code, message: text })
            });
            return;
          }

          if (message.type === "JOIN_SEASON") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleJoinSeasonMessage({ onSpawned: playerFunnel.onSpawned, playerId: session.playerId, isGuest: session.isGuest === true, rallyAnchor: session.rallyAnchor, simulationClient, recordGatewayEvent, sendJson, socket, seasonFullErrorPayload, seasonPendingErrorPayload, checkIntoLobby: seasonLobby.checkIntoLobby, broadcastLobbyUpdate: seasonLobby.broadcastLobbyUpdate, resolveSpawnTile: activeRallyAnchorForOwner, ...joinSeasonReservationDeps(options.hostedSector !== undefined, { store: sectorWaitlistStore, getCurrentSeason: () => simulationClient.getCurrentSeasonSummary() }) }); return; } if (message.type === "SET_COUNTRY_FLAG") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await seasonLobby.setCountryFlag(session.playerId, message.countryFlag, (payload) => sendJson(socket, payload)); return; }
          if (message.type === "SET_COSMETIC" || message.type === "REQUEST_COSMETICS") { await accountCosmetics.handleClientMessage(session.playerId, message, (payload) => sendJson(socket, payload)); return; }
          if (message.type === "SET_TILE_COLOR") { await handleSetTileColorMessage({ playerId: session.playerId, color: message.color, canToggleFog: session.canToggleFog, buildTakenColorSet, incrementColorCollisionRejectedTotal: () => gatewayMetrics.incrementColorCollisionRejectedTotal(), profileStore, invalidateProfileCache, profileOverrides, getCurrentSeasonId: async () => { try { return (await simulationClient.getCurrentSeasonSummary()).seasonId; } catch { return undefined; } }, sendJson: (payload) => sendJson(socket, payload), allSockets: () => playerSubscriptions.allSockets(), socketsForPlayer: (playerId) => playerSubscriptions.socketsForPlayer(playerId), queueOrSendSessionPayload: (targetSocket, targetPayload) => queueOrSendSessionPayload(targetSocket as import("ws").WebSocket, targetPayload) }); return; }
          if (message.type === "SET_HINT_STATE") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleSetHintStateMessage({ playerId: session.playerId, dismissedHints: message.dismissedHints, hintsMuted: message.hintsMuted, onboardingChecklistCompleted: message.onboardingChecklistCompleted, musterUnlockedSeasonId: message.musterUnlockedSeasonId, dashboardQuietedSeasonId: message.dashboardQuietedSeasonId, guideStatus: message.guideStatus, guideSteps: message.guideSteps, guideSeasonId: message.guideSeasonId, metPlayerIds: message.metPlayerIds, metPlayersSeasonId: message.metPlayersSeasonId, profileStore, invalidateProfileCache, sendJson: (payload) => sendJson(socket, payload) }); return; }

          if (message.type === "SET_PROFILE") { await handleSetProfileMessage({ playerId: session.playerId, displayName: message.displayName, color: message.color, canToggleFog: session.canToggleFog, buildTakenColorSet, incrementColorCollisionRejectedTotal: () => gatewayMetrics.incrementColorCollisionRejectedTotal(), buildTakenNameSet, incrementDisplayNameCollisionRejectedTotal: () => gatewayMetrics.incrementDisplayNameCollisionRejectedTotal(), runExclusive: runProfileExclusive, profileStore, invalidateProfileCache, profileOverrides, getCurrentSeasonId: async () => { try { return (await simulationClient.getCurrentSeasonSummary()).seasonId; } catch { return undefined; } }, renamePlayer: socialState.renamePlayer, sendJson: (payload) => sendJson(socket, payload), allSockets: () => playerSubscriptions.allSockets(), socketsForPlayer: (playerId) => playerSubscriptions.socketsForPlayer(playerId), queueOrSendSessionPayload: (targetSocket, targetPayload) => queueOrSendSessionPayload(targetSocket as import("ws").WebSocket, targetPayload), preSerializeBroadcast }); return; }
          if (message.type === "SET_EMAIL_NOTIFICATION_PREFS") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleSetEmailNotificationPrefsMessage({ playerId: session.playerId, prefs: message.prefs, profileStore, invalidateProfileCache, sendJson: (payload) => sendJson(socket, payload) }); return; } if (message.type === "REQUEST_PERSONAL_ACTIVITY") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleRequestPersonalActivityMessage({ playerId: session.playerId, now: () => Date.now(), getPersonalActivityTimeline: (playerId, from, to) => simulationClient.getPersonalActivityTimeline(playerId, from, to), getDiplomacyCards: (playerId, from, to) => socialState.diplomacyActivityCards(playerId, from, to), recordPayloadBytes: (bytes) => gatewayMetrics.observeActivityTimelinePayloadBytes(bytes), recordCardCount: (count) => gatewayMetrics.observeActivityTimelineCardCount(count), recordTruncated: () => gatewayMetrics.incrementActivityTimelineTruncatedTotal(), sendJson: (payload) => sendJson(socket, payload) }); return; } if (message.type === "REQUEST_WORLD_PULSE") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleRequestWorldPulseMessage({ playerId: session.playerId, getActivity: getWorldPulseActivity, profileStore, invalidateProfileCache, recordPayloadBytes: (bytes) => gatewayMetrics.observeWorldPulsePayloadBytes(bytes), sendJson: (payload) => sendJson(socket, payload) }); return; } if (message.type === "ACKNOWLEDGE_ACTIVITY_SEEN") { if (!session.playerId) { sendJson(socket, { type: "ERROR", code: "NO_AUTH", message: "auth first" }); return; } await handleAcknowledgeActivitySeenMessage({ playerId: session.playerId, seenAt: message.seenAt, seasonId: message.seasonId, now: () => Date.now(), getCurrentSeasonId: async () => { try { return (await simulationClient.getCurrentSeasonSummary()).seasonId; } catch { return undefined; } }, profileStore, invalidateProfileCache, sendJson: (payload) => sendJson(socket, payload) }); return; }

          if (await diplomacySocket.handleMessage(message, session, socket)) return;

          if (message.type === "SUBSCRIBE_CHUNKS") {
            ephemeralSimCommands.checkStrandedRegion(session, message);
            viewportDetails.subscribe(socket, session, message);
            return;
          }

          if (ignoredLegacyMessageTypes.has(message.type)) {
            recordGatewayEvent("info", "gateway_ignored_legacy_message", { type: message.type });
            // The rewrite gateway currently pushes a full initial snapshot plus deltas,
            // so legacy preview/detail/chunk messages are safe to ignore during cutover.
            return;
          }

          if (!migratedDurableCommandTypes.has(message.type)) {
            sendJson(socket, {
              type: "ERROR",
              code: "UNSUPPORTED",
              message: `${message.type} not yet migrated to gateway`
            });
            return;
          }

          if (!simulationHealth.connected) {
            recordGatewayEvent("warn", "simulation_command_rejected_unavailable", {
              messageType: message.type,
              simulationLastError: simulationHealth.lastError ?? ""
            });
            sendJson(socket, buildServerStartingErrorPayload(simulationHealth));
            return;
          }

          // Alias — NOT a snapshot. submitDurableCommand increments nextClientSeq
          // synchronously before its first await; using a copy here caused a race
          // where two concurrent WS messages both snapshotted the same seq value,
          // producing a UNIQUE constraint violation on (player_id, client_seq).
          const authedSession = session as GatewaySocketSession;
          // For ATTACK/EXPAND commands we pre-generate the commandId so the
          // expand tracer can use it as a correlationId from the moment the
          // message arrives — before submitDurableCommand assigns it.
          const isFrontierAction = message.type === "ATTACK" || message.type === "EXPAND";
          const preGeneratedCommandId = isFrontierAction
            ? (options.createCommandId ?? (() => crypto.randomUUID()))()
            : undefined;
          const expandTracer = isFrontierAction
            ? createRequestTracer({
                kind: "expand",
                correlationId: preGeneratedCommandId!,
                playerId: session.playerId,
                extra: { actionType: message.type }
              })
            : null;
          const submitDeps = {
            recordGatewayEvent,
            createCommandId: preGeneratedCommandId
              ? () => preGeneratedCommandId
              : (options.createCommandId ?? (() => crypto.randomUUID())),
            now: options.now ?? (() => Date.now()),
            commandStore,
            onCommandSubmitted: (command: { commandId: string }) => {
              pendingInputToStateByCommandId.set(command.commandId, Date.now());
              expandTracer?.stage("gateway_enqueued", { commandId: command.commandId });
            },
            onCommandSubmitFailed: (commandId: string) => {
              pendingInputToStateByCommandId.delete(commandId);
              expandTracer?.stage("gateway_submit_failed", { commandId });
            },
            onError: (phase: string, err: unknown) => {
              if (phase === "persist") {
                recordGatewayEvent("error", "QUEUE_PERSIST_FAILED", {
                  errorName: err instanceof Error ? err.name : undefined,
                  errorCode: (err as { code?: string } | undefined)?.code,
                  message: err instanceof Error ? err.message : String(err),
                  messageType
                });
                app.log.error({ err, phase, messageType }, "gateway persist failed");
              } else {
                recordGatewayEvent("warn", "gateway_submit_secondary_error", {
                  phase,
                  errorName: err instanceof Error ? err.name : undefined,
                  message: err instanceof Error ? err.message : String(err)
                });
                app.log.warn({ err, phase }, "gateway submit secondary error (best-effort path)");
              }
            },
            submitCommand: async (command: Parameters<typeof simulationClient.submitCommand>[0]) => {
              const rpcStartedAt = Date.now();
              expandTracer?.stage("gateway_rpc_start", { commandId: command.commandId });
              try {
                await withTimeout(
                  simulationClient.submitCommand(command),
                  simulationSubmitTimeoutMs,
                  "gateway submit command"
                );
                markSimulationReady();
                expandTracer?.stage("gateway_rpc_end", { commandId: command.commandId });
              } catch (error) {
                expandTracer?.stage("gateway_rpc_timeout_or_error", {
                  commandId: command.commandId,
                  error: error instanceof Error ? error.message : String(error)
                });
                handleSubmitError(error, { commandId: command.commandId, playerId: command.playerId });
                recordGatewayEvent("warn", "simulation_submit_failed", {
                  commandId: command.commandId,
                  playerId: command.playerId,
                  error: error instanceof Error ? error.message : String(error)
                });
                throw error;
              } finally {
                const rpcDurationMs = Date.now() - rpcStartedAt;
                gatewayMetrics.observeGatewaySimRpcLatencyMs(rpcDurationMs);
                if (rpcDurationMs >= slowGatewayRpcWarnMs) {
                  recordGatewayEvent("warn", "simulation_submit_rpc_slow", {
                    commandId: command.commandId,
                    playerId: command.playerId,
                    durationMs: rpcDurationMs,
                    timeoutMs: simulationSubmitTimeoutMs,
                    simulationConnected: simulationHealth.connected,
                    simulationLastError: simulationHealth.lastError ?? ""
                  });
                }
              }
            },
            sendJson: (payload: unknown) => sendJson(socket, payload)
          };
          const trackSubmitLatency = async (submit: () => Promise<void>): Promise<void> => {
            const submitStartedAt = Date.now();
            try {
              await submit();
            } finally {
              const submitDurationMs = Date.now() - submitStartedAt;
              gatewayMetrics.observeGatewayCommandSubmitLatencyMs(submitDurationMs);
              if (submitDurationMs >= slowGatewaySubmitWarnMs) {
                recordGatewayEvent("warn", "gateway_command_submit_slow", {
                  messageType: message.type,
                  playerId: session.playerId,
                  durationMs: submitDurationMs,
                  timeoutMs: simulationSubmitTimeoutMs,
                  simulationConnected: simulationHealth.connected,
                  simulationLastError: simulationHealth.lastError ?? ""
                });
              }
            }
          };
          const dispatchDurableCommand = (type: DurableCommandType, payload: Record<string, unknown>, withMetadata = false): Promise<void> => {
            if (rejectIfCommandRateLimited({ limiter: commandRateLimiter, playerId: authedSession.playerId, commandType: type, rejectedMessage: message, nowMs: Date.now(), socket, sendJson, recordGatewayEvent })) return Promise.resolve();
            return trackSubmitLatency(() => submitDurableCommand(authedSession, { type, payload, ...(withMetadata ? optionalCommandMetadata(message) : {}) }, submitDeps));
          };
          if (message.type === "SETTLE") {
            await dispatchDurableCommand("SETTLE", { x: message.x, y: message.y }, true);
          } else if (message.type === "BUILD_FORT") {
            await dispatchDurableCommand("BUILD_FORT", { x: message.x, y: message.y, ...(message.tier ? { tier: message.tier } : {}) });
          } else if (message.type === "BUILD_OBSERVATORY") {
            await dispatchDurableCommand("BUILD_OBSERVATORY", { x: message.x, y: message.y });
          } else if (message.type === "BUILD_SIEGE_BATTERY") {
            await dispatchDurableCommand("BUILD_SIEGE_BATTERY", { x: message.x, y: message.y, ...(message.tier ? { tier: message.tier } : {}) });
          } else if (message.type === "SET_MUSTER") {
            await dispatchDurableCommand("SET_MUSTER", setMusterCommandPayload(message));
          } else if (message.type === "CLEAR_MUSTER" || message.type === "UPGRADE_MUSTER_CAP") {
            await dispatchDurableCommand(message.type, message.type === "UPGRADE_MUSTER_CAP" ? upgradeMusterCapCommandPayload(message) : { x: message.x, y: message.y });
          } else if (message.type === "WATCH_MUSTER") {
            await ephemeralSimCommands.watchMuster(session, authedSession.playerId, message.x, message.y);
          } else if (message.type === "UNWATCH_MUSTER") {
            await ephemeralSimCommands.unwatchMuster(session, authedSession.playerId);
          } else if (message.type === "BUILD_ECONOMIC_STRUCTURE" || message.type === "ASSIGN_REFINERY_FIELD") {
            // Schema-parsed, so ASSIGN_REFINERY_FIELD always carries its field and the helper always dispatches.
            await dispatchEconomicBuildOrRefineryCommand(message, dispatchDurableCommand);
          } else if (message.type === "CANCEL_FORT_BUILD") {
            await dispatchDurableCommand("CANCEL_FORT_BUILD", { x: message.x, y: message.y });
          } else if (message.type === "CANCEL_STRUCTURE_BUILD") {
            await dispatchDurableCommand("CANCEL_STRUCTURE_BUILD", { x: message.x, y: message.y });
          } else if (message.type === "RUSH_BUY") {
            await dispatchDurableCommand("RUSH_BUY", { x: message.x, y: message.y }, true);
          } else if (message.type === "CANCEL_SETTLE") {
            await dispatchDurableCommand("CANCEL_SETTLE", { x: message.x, y: message.y });
          } else if (message.type === "REMOVE_STRUCTURE") {
            await dispatchDurableCommand("REMOVE_STRUCTURE", { x: message.x, y: message.y });
          } else if (message.type === "CANCEL_SIEGE_BATTERY_BUILD") {
            await dispatchDurableCommand("CANCEL_SIEGE_BATTERY_BUILD", { x: message.x, y: message.y });
          } else if (message.type === "UNCAPTURE_TILE") {
            await dispatchDurableCommand("UNCAPTURE_TILE", { x: message.x, y: message.y }, true);
          } else if (message.type === "CHOOSE_TECH") {
            await dispatchDurableCommand("CHOOSE_TECH", { techId: message.techId });
          } else if (message.type === "CHOOSE_DOMAIN") {
            const trickleResource = (message as { chosenTrickleResource?: unknown }).chosenTrickleResource;
            const validTrickle = isChosenTrickleResource(trickleResource) ? trickleResource : undefined;
            await dispatchDurableCommand("CHOOSE_DOMAIN", {
              domainId: message.domainId,
              ...(validTrickle ? { chosenTrickleResource: validTrickle } : {})
            });
          } else if (message.type === "CANCEL_CAPTURE") {
            await dispatchDurableCommand("CANCEL_CAPTURE", {});
          } else if (message.type === "SET_CONVERTER_STRUCTURE_ENABLED" || message.type === "SET_CONVERTER_STRUCTURE_MODE" || message.type === "SET_OBSERVATORY_ENABLED") {
            await dispatchDurableCommand(
              message.type,
              message.type === "SET_CONVERTER_STRUCTURE_MODE" ? { x: message.x, y: message.y, mode: message.mode } : { x: message.x, y: message.y, enabled: message.enabled },
              true
            );
          } else if (await dispatchAfcOrRevealCommand(message, dispatchDurableCommand)) {
          } else if (message.type === "AETHER_LANCE" || message.type === "AETHER_EMP") {
            await dispatchDurableCommand(message.type, { x: message.x, y: message.y }, true);
          } else if (message.type === "CAST_AETHER_BRIDGE") {
            await dispatchDurableCommand("CAST_AETHER_BRIDGE", { x: message.x, y: message.y }, true);
          } else if (message.type === "CAST_AETHER_WALL") {
            await dispatchDurableCommand(
              "CAST_AETHER_WALL",
              { x: message.x, y: message.y, direction: message.direction, length: message.length },
              true
            );
          } else if (message.type === "SIPHON_TILE") {
            await dispatchDurableCommand("SIPHON_TILE", { x: message.x, y: message.y }, true);
          } else if (message.type === "PURGE_SIPHON" || message.type === "CANCEL_SIPHON") {
            await dispatchDurableCommand(message.type, { x: message.x, y: message.y }, true);
          } else if (message.type === "CREATE_MOUNTAIN" || message.type === "REMOVE_MOUNTAIN") {
            await dispatchDurableCommand(message.type, { x: message.x, y: message.y }, true);
          } else if (message.type === "RETORT_RECAST") {
            await dispatchDurableCommand("RETORT_RECAST", { x: message.x, y: message.y, targetResource: message.targetResource }, true);
          } else if (message.type === "SKY_DOCK_BOMBARD") {
            await dispatchDurableCommand(
              "SKY_DOCK_BOMBARD",
              { fromX: message.fromX, fromY: message.fromY, toX: message.toX, toY: message.toY },
              true
            );
          } else if (message.type === "IMPERIAL_EXCHANGE_LEVY") {
            await dispatchDurableCommand(
              "IMPERIAL_EXCHANGE_LEVY",
              { fromX: message.fromX, fromY: message.fromY, toX: message.toX, toY: message.toY },
              true
            );
          } else if (message.type === "SOVEREIGN_SIEGE_ENGINE_STRIKE") {
            await dispatchDurableCommand(
              "SOVEREIGN_SIEGE_ENGINE_STRIKE",
              { fromX: message.fromX, fromY: message.fromY, toX: message.toX, toY: message.toY },
              true
            );
          } else if (message.type === "AEGIS_LOCK") {
            await dispatchDurableCommand("AEGIS_LOCK", { fromX: message.fromX, fromY: message.fromY }, true);
          } else if (message.type === "ASTRAL_DOCK_LAUNCH") {
            await dispatchDurableCommand("ASTRAL_DOCK_LAUNCH", { fromX: message.fromX, fromY: message.fromY }, true);
          } else if (message.type === "UPGRADE_TOWN_TIER" || message.type === "NAME_ISLAND" || message.type === "EXPLORE") {
            await dispatchDurableCommand(message.type, { x: message.x, y: message.y, ...(message.type === "NAME_ISLAND" ? { name: message.name } : {}), ...(message.type === "EXPLORE" && message.waypoints ? { waypoints: message.waypoints } : {}) }, true);
          } else if (message.type === "SET_AUTO_SETTLE_PREFS") {
            await dispatchDurableCommand("SET_AUTO_SETTLE_PREFS", autoSettlePrefsCommandPayload(message));
          } else if (isDevQueueWaypointMessageType(message.type)) {
            await dispatchDurableCommand(message.type, devQueueWaypointCommandPayload(message));
          } else if (message.type === "ATTACK" || message.type === "EXPAND") {
            // The only migratedDurableCommandTypes members not already handled
            // by name above — everything else was rejected as UNSUPPORTED earlier.
            const metadata = optionalCommandMetadata(message);
            await trackSubmitLatency(() =>
              submitFrontierCommand(
                authedSession,
                {
                  type: message.type,
                  fromX: message.fromX,
                  fromY: message.fromY,
                  toX: message.toX,
                  toY: message.toY,
                  ...(message.type === "ATTACK" && typeof message.commitManpower === "number" ? { commitManpower: message.commitManpower } : {}), // D6 commitment choice
                  commandId: preGeneratedCommandId!, ...metadata
                },
                submitDeps
              )
            );
            expandTracer?.done();
          }
        } catch (error) {
          recordGatewayEvent("error", "gateway_websocket_message_failed", {
            messageType,
            errorName: error instanceof Error ? error.name : undefined,
            message: error instanceof Error ? error.message : String(error)
          });
          app.log.error({ err: error, messageType }, "gateway websocket message handling failed");
          sendJson(socket, { type: "ERROR", code: "GATEWAY_INTERNAL_ERROR", message: "gateway failed to handle message" });
        }
      });

      // Close codes (developer.mozilla.org/docs/Web/API/CloseEvent/code): 1000/1001 are
      // normal; anything else (1006 no-close-frame, 1011, etc.) is "abnormal".
      socket.on("close", (code: number, reason: Buffer) => {
        gatewayMetrics.incrementWebsocketDisconnectTotal();
        const isNormalClose = code === 1000 || code === 1001;
        if (!isNormalClose) gatewayMetrics.incrementWebsocketAbnormalDisconnectTotal();
        playerFunnel.onSocketClosed(session.sessionId);
        if (!session.playerId) return;
        const closingPlayerId = session.playerId;
        const closeReason = reason?.toString("utf8").slice(0, 200) ?? "";
        recordGatewayEvent(isNormalClose ? "info" : "warn", "gateway_websocket_closed", { playerId: closingPlayerId, code, reason: closeReason, sessionId: session.sessionId });
        slackAlerter?.alertPlayerDisconnected(closingPlayerId, { code, reason: closeReason, isNormalClose });
        // clientSeq 0 by design: the simulation exempts UNWATCH_MUSTER from
        // durable persistence (ephemeral view toggle), so no UNIQUE
        // (player_id, client_seq) row is ever written for it — no need to
        // burn a store round-trip allocating a real sequence here.
        void simulationClient.submitCommand({
          commandId: `unwatch-muster:close:${session.sessionId}:${Date.now()}`,
          sessionId: session.sessionId, playerId: closingPlayerId, clientSeq: 0, issuedAt: Date.now(),
          type: "UNWATCH_MUSTER", payloadJson: "{}"
        }).catch(() => { /* best-effort on disconnect */ });
        void playerSubscriptions.removeSocket(closingPlayerId, socket).then(() => {
          syncGatewaySnapshotMetricsFromCache(closingPlayerId);
          const remainingSockets = [...playerSubscriptions.socketsForPlayer(closingPlayerId)];
          if (session.fogDisabled && remainingSockets.length > 0) syncSpectating(closingPlayerId);
          evictSeededPlayerId(closingPlayerId);
          if (remainingSockets.length === 0) { commandRateLimiter.releasePlayer(closingPlayerId); playerMessageReplay.forget(closingPlayerId); }
        }).catch((error) => app.log.error({ err: error, playerId: closingPlayerId }, "failed to unsubscribe player"));
      });
    });
  });

  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 3101;

  return {
    app,
    async start(): Promise<{ host: string; port: number; address: string; wsUrl: string }> {
      await app.listen({ host, port: requestedPort });
      const addressInfo = app.server.address();
      const resolvedPort =
        typeof addressInfo === "object" && addressInfo && "port" in addressInfo ? Number(addressInfo.port) : requestedPort;
      return {
        host,
        port: resolvedPort,
        address: `http://${host}:${resolvedPort}`,
        wsUrl: `ws://${host}:${resolvedPort}/ws`
      };
    },
    notifyDeployment(): void {
      const payload = preSerializeBroadcast({ type: "SERVER_DEPLOYING" });
      for (const socket of playerSubscriptions.allSockets()) {
        try { sendJsonToSocket(socket, payload); } catch {}
      }
    },
    async close(): Promise<void> {
      await gatewayBootstrapStringifier.close();
      await app.close();
    }
  };
};
