// A worn regiment waiting at its town or AFC refills from the House's manpower pool at the training rate
// (docs/standing-regiments-plan.md §5.1, built after the 2026-12-26 playtest: "nothing heals; a worn regiment stays
// worn"). One regiment's REGIMENT_SIZE takes REGIMENT_TRAIN_MS, paid as it comes, in REGIMENT_REFILL_STEP steps so a
// refill isn't a push to the House every second. It pauses while the pool is dry and never takes the pool below 0.
import type { DomainPlayer } from "@border-empires/game-domain";
import { REGIMENT_SIZE, REGIMENT_TRAIN_MS, type RegimentState } from "@border-empires/shared";

/** Manpower a refill pays at a time. */
export const REGIMENT_REFILL_STEP = 10;

/** Refills a regiment waiting at home; returns the manpower paid. See refillRegiment. */
export const refillRegimentAtHome = (player: DomainPlayer, regiment: RegimentState, nowMs: number, reserve = 0): number => {
  if (regiment.status !== "STATIONED") {
    if (regiment.refilledAt !== undefined) delete regiment.refilledAt;
    return 0;
  }
  return refillRegiment(player, regiment, nowMs, reserve);
};

/**
 * Refills `regiment` for the time since it last did, a whole one taking `fullMs`; returns the manpower paid (0 when
 * nothing changed). It starts its clock the first tick it is worn; one at full strength drops it. The pool keeps
 * `reserve`.
 */
export const refillRegiment = (player: DomainPlayer, regiment: { size: number; refilledAt?: number | undefined }, nowMs: number, reserve = 0, fullMs: number = REGIMENT_TRAIN_MS): number => {
  if (regiment.size >= REGIMENT_SIZE) {
    if (regiment.refilledAt !== undefined) delete regiment.refilledAt;
    return 0;
  }
  if (regiment.refilledAt === undefined) {
    regiment.refilledAt = nowMs;
    return 0;
  }
  // Rounded: 100 - 99.9 is a hair under 0.1, which paid nothing and left it at 99.9 for good.
  const missing = Math.round((REGIMENT_SIZE - regiment.size) * 10) / 10;
  const earned = ((nowMs - regiment.refilledAt) * REGIMENT_SIZE) / fullMs;
  // Wait for a whole step, unless what's left is smaller.
  if (earned < Math.min(REGIMENT_REFILL_STEP, missing)) return 0;
  // `reserve`: manpower the pool keeps (an AI House's build floor, so refills never starve its building).
  const paid = Math.floor(Math.min(earned, missing, Math.max(0, player.manpower - reserve)) * 10) / 10;
  if (paid <= 0) {
    // Pool dry: the clock waits with it, rather than banking a refill for later.
    regiment.refilledAt = nowMs;
    return 0;
  }
  player.manpower -= paid;
  regiment.size = Math.min(REGIMENT_SIZE, Math.round((regiment.size + paid) * 10) / 10);
  if (regiment.size >= REGIMENT_SIZE) delete regiment.refilledAt;
  else regiment.refilledAt = nowMs;
  return paid;
};
