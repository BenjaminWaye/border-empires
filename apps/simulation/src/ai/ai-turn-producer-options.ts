/**
 * Wires the AI turn schedule (ai-turn-schedule.ts) into the worker AI
 * producer's existing hooks, so the producer loop itself is unchanged:
 * - playerBudgetCheck: a sleeping AI is skipped before it plans (and before
 *   the CPU budget tracker sees it).
 * - onCommand: every submitted command keeps the turn going.
 * - onNoCommand: plans that return nothing can end the turn.
 * Each turn end counts as sim_ai_tick_throttled_total{reason="turn_ended"}
 * and logs "simulation ai turn ended".
 *
 * SIMULATION_AI_TURNS=0 turns the schedule off (AIs plan continuously, as
 * before 2026-12-14).
 */
import type { createWorkerAiCommandProducer } from "./ai-command-producer-worker.js";
import { createAiTurnSchedule, type AiTurnEnded } from "./ai-turn-schedule.js";

type WorkerAiProducerOptions = Parameters<typeof createWorkerAiCommandProducer>[0];

/** Mirrors the producer's defaults (ai-command-producer-worker.ts). */
const DEFAULT_PLAYER_SYNC_INTERVAL_MS = 5_000;
const DEFAULT_PERIODIC_PLAYER_SYNC_BATCH_SIZE = 1;
/** Slack on top of one full periodic sync cycle before an AI may be judged idle. */
const RESYNC_MARGIN_MS = 15_000;

export type AiTurnHooks = {
  enabled: boolean;
  now?: () => number;
  onTurnEnded: (sample: AiTurnEnded & { sleepingAis: number }) => void;
};

export const aiTurnsEnabledFromEnv = (env: NodeJS.ProcessEnv = process.env): boolean => env.SIMULATION_AI_TURNS !== "0";

export const createAiTurnHooks = (
  metrics: { incrementSimAiTickThrottled: (reason: "turn_ended") => void },
  emitLog: (level: "info", message: string, payload: Record<string, unknown>) => void,
  env: NodeJS.ProcessEnv = process.env
): AiTurnHooks => ({
  enabled: aiTurnsEnabledFromEnv(env),
  onTurnEnded: (sample) => {
    metrics.incrementSimAiTickThrottled("turn_ended");
    emitLog("info", "simulation ai turn ended", { ...sample, sleepUntil: new Date(sample.sleepUntilMs).toISOString() });
  }
});

/**
 * Worst case before every AI's planner view has been re-exported once by the
 * producer's periodic round-robin sync: the refill is credited lazily and
 * only reaches the planner on export.
 */
export const periodicPlayerSyncCycleMs = (options: Pick<WorkerAiProducerOptions, "aiPlayerIds" | "playerSyncIntervalMs" | "periodicPlayerSyncBatchSize">): number => {
  const intervalMs = Math.max(25, options.playerSyncIntervalMs ?? DEFAULT_PLAYER_SYNC_INTERVAL_MS);
  const batchSize = Math.max(1, options.periodicPlayerSyncBatchSize ?? DEFAULT_PERIODIC_PLAYER_SYNC_BATCH_SIZE);
  return intervalMs * Math.ceil(options.aiPlayerIds.length / batchSize);
};

export const withAiTurns = (options: WorkerAiProducerOptions, hooks: AiTurnHooks): WorkerAiProducerOptions => {
  if (!hooks.enabled) return options;
  const schedule = createAiTurnSchedule({
    now: hooks.now ?? options.now ?? Date.now,
    minTurnMs: periodicPlayerSyncCycleMs(options) + RESYNC_MARGIN_MS,
    onTurnEnded: (sample) => hooks.onTurnEnded({ ...sample, sleepingAis: schedule.sleepingCount() })
  });
  const { playerBudgetCheck: budgetCheck, onCommand, onNoCommand } = options;
  return {
    ...options,
    playerBudgetCheck: (playerId) => schedule.canPlan(playerId) && (budgetCheck ? budgetCheck(playerId) : true),
    onCommand: (sample) => {
      schedule.recordCommand(sample.playerId);
      onCommand?.(sample);
    },
    onNoCommand: (diagnostic) => {
      schedule.recordNoCommand(diagnostic.playerId);
      onNoCommand?.(diagnostic);
    }
  };
};
