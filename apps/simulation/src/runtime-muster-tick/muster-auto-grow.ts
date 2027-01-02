// A human flag on standing orders (Take towns, Inflict losses, Hold the border) whose nearest target
// costs more than the flag can hold grows to fit it and saves up, instead of skipping it (owner
// decision 2026-12-08, flag orders: the player picked that kind of target). A plain Clear nearby flag
// keeps skipping such a target for one it can afford, and the client offers Grow Flag, as before.
// It never grows past the player's manpower cap, nor past a spending limit set with its orders (MusterState.spendCap): such a
// target is still skipped and reported as unfundableTarget, as before. An AI flag grows only for a battle against
// regiments (`aiBattle`, muster-regiment-sizing.ts).
import { musterCapLevelToFit, type MusterState } from "@border-empires/shared";
import type { AdvanceCandidate, UnfundableTarget } from "./muster-auto-fire-shared.js";

type Picked = { best: AdvanceCandidate | undefined; unfundable: UnfundableTarget | undefined };

export const autoGrowForTarget = (
  human: boolean,
  nearest: AdvanceCandidate | undefined,
  picked: Picked,
  muster: MusterState | undefined,
  manpowerCap: number,
  aiBattle = false
): { picked: Picked; capLevel: number } | undefined => {
  if (!nearest || !picked.unfundable || !muster || !(aiBattle || (human && muster.focus))) return undefined;
  const limit = muster?.spendCap && muster.spendCap > 0 ? Math.min(muster.spendCap, manpowerCap) : manpowerCap;
  if (nearest.required > limit) return undefined;
  return { picked: { best: undefined, unfundable: undefined }, capLevel: musterCapLevelToFit(manpowerCap, muster?.capLevel, nearest.required) };
};

/**
 * The flag's chosen effort, held within its spending limit but never below the target's floor:
 * a Double flag with a 300 MP limit commits at most 300, where it would otherwise save up forever.
 */
export const clampCommitToStageLimit = (commit: number | undefined, required: number, spendCap: number | undefined): number | undefined =>
  commit === undefined || !spendCap || spendCap <= 0 ? commit : Math.max(required, Math.min(commit, spendCap));
