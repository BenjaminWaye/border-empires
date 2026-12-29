// How a march shares out the manpower its player committed. The commitment is chosen against the march's
// target, but every garrisoned tile on the way used to get all of it: a 1,050-manpower march on a town spent
// the lot on the tile in front of it, at 89%, and never reached the town (fast playtest run 6, pt-warlord).
// Now a fight on the way gets a quarter of the march, or double its own floor when that is more, and the target
// gets what is left. A quarter to a third is where the chance of taking both is best: less and the march is
// beaten back at the first tile (which can cost the flag's own ground), more and nothing is left to strike with. Shared by the
// server's march (runtime-muster-march.ts) and the client's Commit march sheet, so the sheet's figures hold.

import { ADVANCE_MAX_EFFORT_MULTIPLIER, flagCommitForTarget } from "../capture-hold/capture-hold.js";

/** The share of the march a garrisoned tile on the way gets. */
export const MARCH_STEP_SHARE = 0.25;

type BudgetTile = { ownershipState?: string | undefined; captureHoldUntil?: number | undefined };

/** What a fight on the way to the target commits; undefined where commitment can't change the odds (flagCommitForTarget). */
export const marchStepCommit = (tile: BudgetTile | undefined, commit: number | undefined, required: number, nowMs: number): number | undefined => {
  if (tile?.ownershipState !== "SETTLED") return flagCommitForTarget(tile, commit, nowMs);
  return commit ? Math.max(required, Math.min(commit, Math.max(required * ADVANCE_MAX_EFFORT_MULTIPLIER, Math.round(commit * MARCH_STEP_SHARE)))) : undefined;
};

/**
 * The commitment left for the target after `spent` went on the way. What the pool can put back into the flag
 * costs the target nothing; the rest comes off, so the march strikes with what it has instead of standing for
 * hours until the pool refills. Never below the target's own floor.
 */
export const marchCommitAfterStep = (input: { commit: number; spent: number; held: number; pool: number; targetFloor: number }): number => {
  const before = Math.max(0, input.held + input.pool);
  const covered = (total: number): number => Math.min(input.commit, Math.max(0, total));
  const lost = covered(before) - covered(before - input.spent);
  return Math.max(Math.min(input.commit, input.targetFloor), Math.floor(input.commit - lost));
};
