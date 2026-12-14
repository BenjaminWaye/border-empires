/**
 * AI turns (owner decision 2026-12-14): manpower is paid in one refill every
 * MANPOWER_REFILL_WINDOW_MS (4h), so a seasonal AI plays the way a human
 * does: a turn starts at its own refill, ends once it has nothing left to do,
 * and it does not plan again until its next refill.
 *
 * - "Nothing left to do" is measured on plans, not on wall time: the turn
 *   ends after AI_TURN_IDLE_PLANS plans in a row returned no command AND
 *   AI_TURN_IDLE_MS has passed since its last command. Time the producer
 *   spends not reaching the AI (human backlog, checkpoint, CPU budget)
 *   therefore never ends a turn.
 * - An idle end is also held off until minTurnMs after the turn started, so
 *   the planner has resynced the player view (manpower is refreshed only on
 *   export) after the refill before the AI is judged idle.
 * - AI_TURN_MAX_MS is a backstop for an AI whose commands keep being
 *   submitted (and rejected) without it ever running out of things to try.
 * - The AI sleeps until its next refill plus AI_TURN_WAKE_GRACE_MS.
 * - Diplomacy is not paused: the gateway answers offers and asks for peace
 *   on its own loop (proactive-ai-diplomacy.ts), like a player who logs in
 *   when an email alert says they are under attack.
 *
 * State is one entry per AI player id, and only the producer's fixed AI id
 * list ever reaches it, so it is bounded by the AI count. It is not
 * persisted: after a restart every AI starts a fresh turn.
 */
import { nextManpowerRefillAtMs } from "@border-empires/shared";

export const AI_TURN_IDLE_PLANS = 3;
export const AI_TURN_IDLE_MS = 2 * 60_000;
export const AI_TURN_MAX_MS = 2 * 60 * 60_000;
export const AI_TURN_WAKE_GRACE_MS = 30_000;

export type AiTurnEndReason = "idle" | "turn_cap";

export type AiTurnEnded = {
  playerId: string;
  reason: AiTurnEndReason;
  turnMs: number;
  commandCount: number;
  sleepUntilMs: number;
};

type PlayingState = { phase: "playing"; startedAt: number; lastCommandAt: number; commandCount: number; noCommandStreak: number };
type TurnState = PlayingState | { phase: "asleep"; sleepUntilMs: number };

export type AiTurnSchedule = {
  /** False while the player sleeps between turns; starts a new turn when its wake time has passed. */
  canPlan: (playerId: string) => boolean;
  recordCommand: (playerId: string) => void;
  /** A plan for this player returned no command; may end the turn. */
  recordNoCommand: (playerId: string) => void;
  sleepingCount: () => number;
};

export const createAiTurnSchedule = (deps: {
  now: () => number;
  /** Earliest an idle end may come after a turn starts (default AI_TURN_IDLE_MS). */
  minTurnMs?: number;
  onTurnEnded?: (sample: AiTurnEnded) => void;
  nextRefillAtMs?: (playerId: string, nowMs: number) => number;
}): AiTurnSchedule => {
  const nextRefillAtMs = deps.nextRefillAtMs ?? ((playerId: string, nowMs: number) => nextManpowerRefillAtMs(playerId, nowMs));
  const minTurnMs = Math.max(AI_TURN_IDLE_MS, deps.minTurnMs ?? 0);
  const stateByPlayer = new Map<string, TurnState>();

  const startTurn = (playerId: string, nowMs: number): void => {
    stateByPlayer.set(playerId, { phase: "playing", startedAt: nowMs, lastCommandAt: nowMs, commandCount: 0, noCommandStreak: 0 });
  };

  const endTurn = (playerId: string, state: PlayingState, reason: AiTurnEndReason, nowMs: number): void => {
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
      return true;
    },
    recordCommand: (playerId) => {
      const state = stateByPlayer.get(playerId);
      if (state?.phase !== "playing") return;
      state.lastCommandAt = deps.now();
      state.commandCount += 1;
      state.noCommandStreak = 0;
    },
    recordNoCommand: (playerId) => {
      const state = stateByPlayer.get(playerId);
      if (state?.phase !== "playing") return;
      state.noCommandStreak += 1;
      const nowMs = deps.now();
      if (state.noCommandStreak < AI_TURN_IDLE_PLANS) return;
      if (nowMs - state.lastCommandAt < AI_TURN_IDLE_MS || nowMs - state.startedAt < minTurnMs) return;
      endTurn(playerId, state, "idle", nowMs);
    },
    sleepingCount: () => {
      let count = 0;
      for (const state of stateByPlayer.values()) if (state.phase === "asleep") count += 1;
      return count;
    }
  };
};
