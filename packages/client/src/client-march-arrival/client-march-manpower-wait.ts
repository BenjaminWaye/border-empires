// How long a march stands still for manpower. Its land is paid from the pool as it goes; with too little the march waits
// for the next refills, hours away, while the sheet said "~6 min of marching" and the tracker "~3 min or more"
// (six-player playtest 2026-12-31, Jay: four regiments stopped 5 tiles short, 30 manpower left, the next refill +23).
import { freshNextBatchAmount, msUntilManpowerFull, nextManpowerRefillForPlayer } from "../client-manpower-gauge/client-manpower-refill.js";
import type { ClientState } from "../client-state/client-state.js";

export type MarchManpowerState = Pick<ClientState, "me"> &
  Partial<Pick<ClientState, "manpower" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "nextManpowerBatchAmountAt">>;

/** 0 when the pool covers `need` now; undefined when the refills aren't known, or none is coming. */
export const marchManpowerWaitMs = (state: MarchManpowerState, need: number, nowMs: number): number | undefined => {
  if (state.manpower === undefined || need <= state.manpower) return 0;
  const refillAt = nextManpowerRefillForPlayer(state.me, nowMs);
  if (refillAt === undefined || state.manpowerRegenPerMinute === undefined) return undefined;
  const nextAmount = freshNextBatchAmount(state.me, state.nextManpowerBatchAmount, state.nextManpowerBatchAmountAt, nowMs);
  return msUntilManpowerFull(state.manpower, need, state.manpowerRegenPerMinute, refillAt, nowMs, nextAmount);
};
