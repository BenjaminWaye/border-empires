/**
 * Wires the AI turn schedule (ai-turn-schedule.ts) into the worker AI
 * producer's existing hooks, so the producer loop itself is unchanged:
 * - playerBudgetCheck: a sleeping AI is skipped before it plans (and before
 *   the CPU budget tracker sees it), counted as sim_ai_tick_throttled_total
 *   {reason="turn_asleep"}.
 * - onCommand: every submitted command keeps the turn going.
 *
 * SIMULATION_AI_TURNS=0 turns the schedule off (AIs plan continuously, as
 * before 2026-12-14).
 */
import type { createWorkerAiCommandProducer } from "./ai-command-producer-worker.js";
import { createAiTurnSchedule, type AiTurnEnded } from "./ai-turn-schedule.js";

type WorkerAiProducerOptions = Parameters<typeof createWorkerAiCommandProducer>[0];

export type AiTurnHooks = {
  enabled: boolean;
  now?: () => number;
  onAsleepSkip: () => void;
  onTurnEnded: (sample: AiTurnEnded & { sleepingAis: number }) => void;
};

export const aiTurnsEnabledFromEnv = (env: NodeJS.ProcessEnv = process.env): boolean => env.SIMULATION_AI_TURNS !== "0";

export const createAiTurnHooks = (
  metrics: { incrementSimAiTickThrottled: (reason: "turn_asleep") => void },
  emitLog: (level: "info", message: string, payload: Record<string, unknown>) => void,
  env: NodeJS.ProcessEnv = process.env
): AiTurnHooks => ({
  enabled: aiTurnsEnabledFromEnv(env),
  onAsleepSkip: () => metrics.incrementSimAiTickThrottled("turn_asleep"),
  onTurnEnded: (sample) => emitLog("info", "simulation ai turn ended", { ...sample, sleepUntil: new Date(sample.sleepUntilMs).toISOString() })
});

export const withAiTurns = (options: WorkerAiProducerOptions, hooks: AiTurnHooks): WorkerAiProducerOptions => {
  if (!hooks.enabled) return options;
  const now = hooks.now ?? options.now ?? Date.now;
  const schedule = createAiTurnSchedule({
    now,
    onTurnEnded: (sample) => hooks.onTurnEnded({ ...sample, sleepingAis: schedule.sleepingCount() })
  });
  const budgetCheck = options.playerBudgetCheck;
  const onCommand = options.onCommand;
  return {
    ...options,
    playerBudgetCheck: (playerId) => {
      if (!schedule.canPlan(playerId)) {
        hooks.onAsleepSkip();
        return false;
      }
      return budgetCheck ? budgetCheck(playerId) : true;
    },
    onCommand: (sample) => {
      schedule.recordCommand(sample.playerId);
      onCommand?.(sample);
    }
  };
};
