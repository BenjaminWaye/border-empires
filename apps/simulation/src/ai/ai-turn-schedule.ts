/**
 * AI turns (owner decision 2026-12-14): manpower is paid in one refill every
 * MANPOWER_REFILL_WINDOW_MS (4h), so a seasonal AI plays the way a human
 * does: a turn starts at its own refill, ends once it has nothing left to do,
 * and it does not plan again until its next refill.
 *
 * - A turn ends when the AI has issued no command for AI_TURN_IDLE_MS (it
 *   is out of manpower or has nothing it wants), or after AI_TURN_MAX_MS,
 *   the length of a long human visit.
 * - The AI sleeps until its next refill plus AI_TURN_WAKE_GRACE_MS, so the
 *   refill has been credited and synced to the planner before it plans.
 * - Diplomacy is not paused: the gateway answers offers and asks for peace
 *   on its own loop (proactive-ai-diplomacy.ts), like a player who logs in
 *   when an email alert says they are under attack.
 *
 * State is one entry per AI player id, and only the producer's fixed AI id
 * list ever reaches it, so it is bounded by the AI count. It is not persisted: after a restart every AI
 * starts a fresh turn and goes back to sleep once idle.
 */
import { nextManpowerRefillAtMs } from "@border-empires/shared";

export const AI_TURN_IDLE_MS = 2 * 60_000;
export const AI_TURN_MAX_MS = 30 * 60_000;
export const AI_TURN_WAKE_GRACE_MS = 30_000;

export type AiTurnEndReason = "idle" | "turn_cap";

export type AiTurnEnded = {
  playerId: string;
  reason: AiTurnEndReason;
  turnMs: number;
  commandCount: number;
  sleepUntilMs: number;
};

type TurnState =
  | { phase: "playing"; startedAt: number; lastCommandAt: number; commandCount: number }
  | { phase: "asleep"; sleepUntilMs: number };

export type AiTurnSchedule = {
  /** False while the player sleeps between turns; starts a new turn when its wake time has passed. */
  canPlan: (playerId: string) => boolean;
  recordCommand: (playerId: string) => void;
  sleepingCount: () => number;
};

export const createAiTurnSchedule = (deps: {
  now: () => number;
  onTurnEnded?: (sample: AiTurnEnded) => void;
  nextRefillAtMs?: (playerId: string, nowMs: number) => number;
}): AiTurnSchedule => {
  const nextRefillAtMs = deps.nextRefillAtMs ?? ((playerId: string, nowMs: number) => nextManpowerRefillAtMs(playerId, nowMs));
  const stateByPlayer = new Map<string, TurnState>();

  const startTurn = (playerId: string, nowMs: number): void => {
    stateByPlayer.set(playerId, { phase: "playing", startedAt: nowMs, lastCommandAt: nowMs, commandCount: 0 });
  };

  const endTurn = (playerId: string, state: Extract<TurnState, { phase: "playing" }>, reason: AiTurnEndReason, nowMs: number): void => {
    const sleepUntilMs = nextRefillAtMs(playerId, nowMs) + AI_TURN_WAKE_GRACE_MS;
    stateByPlayer.set(playerId, { phase: "asleep", sleepUntilMs });
    deps.onTurnEnded?.({ playerId, reason, turnMs: nowMs - state.startedAt, commandCount: state.commandCount, sleepUntilMs });
  };

  return {
    canPlan: (playerId) => {
      const nowMs = deps.now();
      const state = stateByPlayer.get(playerId);
      if (!state) {
        startTurn(playerId, nowMs);
        return true;
      }
      if (state.phase === "asleep") {
        if (nowMs < state.sleepUntilMs) return false;
        startTurn(playerId, nowMs);
        return true;
      }
      if (nowMs - state.startedAt >= AI_TURN_MAX_MS) {
        endTurn(playerId, state, "turn_cap", nowMs);
        return false;
      }
      if (nowMs - state.lastCommandAt >= AI_TURN_IDLE_MS) {
        endTurn(playerId, state, "idle", nowMs);
        return false;
      }
      return true;
    },
    recordCommand: (playerId) => {
      const state = stateByPlayer.get(playerId);
      if (state?.phase !== "playing") return;
      state.lastCommandAt = deps.now();
      state.commandCount += 1;
    },
    sleepingCount: () => {
      let count = 0;
      for (const state of stateByPlayer.values()) if (state.phase === "asleep") count += 1;
      return count;
    }
  };
};
