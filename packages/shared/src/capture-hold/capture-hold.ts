import { FRONTIER_ATTACK_MUSTER_COST, MUSTER_ATTACK_COST } from "../config.js";

// Capture hold: a tile taken by ATTACK lands as FRONTIER, and FRONTIER ground
// otherwise has zero defense (defenderBattle in frontier-combat.ts) -- so the
// previous owner could retake a freshly captured dock or town at a guaranteed
// 100% for the cheap frontier muster cost, and the capture would just
// ping-pong back and forth. For CAPTURE_HOLD_MS after the capture the new
// owner's troops "hold ground" on the tile: it defends with
// CAPTURE_HOLD_DEFENSE_MULT (the same 1.0x a plain unfortified tile starts
// from, no fort/town/garrison bonus), long enough to garrison (SETTLE, which
// takes the frontier claim time) it. Ordinary FRONTIER land that was never captured keeps
// zero defense, so normal frontier raiding is unchanged.

export const CAPTURE_HOLD_MS = 60_000;
export const CAPTURE_HOLD_DEFENSE_MULT = 1;

/** Whether a tile is inside its post-capture hold window at `nowMs`. Only FRONTIER tiles use it -- SETTLED tiles already defend on their own. */
export const isCaptureHoldActive = (
  tile: { ownershipState?: string | undefined; captureHoldUntil?: number | undefined } | undefined,
  nowMs: number
): boolean =>
  tile?.ownershipState === "FRONTIER" && typeof tile.captureHoldUntil === "number" && tile.captureHoldUntil > nowMs;

/**
 * Shortest garrison (SETTLE) time a tile allows when one starts at `startedAt`:
 * the time left in its hold window, or 0. A captured tile only becomes
 * SETTLED once its hold ends, so a captured fort never defends and a captured
 * resource never pays resource slots while the capturing troops still hold it.
 */
export const captureHoldSettleFloorMs = (
  tile: { ownershipState?: string | undefined; captureHoldUntil?: number | undefined } | undefined,
  startedAt: number
): number => (isCaptureHoldActive(tile, startedAt) ? tile!.captureHoldUntil! - startedAt : 0);

/** The tile fields that say whether an attack on it meets anyone. */
export type FrontierDefenceTile = {
  ownershipState?: string | undefined;
  captureHoldUntil?: number | undefined;
  ownerId?: string | null | undefined;
  muster?: { ownerId?: string | undefined; regiments?: readonly unknown[] | undefined } | null | undefined;
};

/**
 * A FRONTIER tile under its owner's flag with regiments standing on it (owner 2026-12-27: regiments on a flag defend
 * its tile). An attack on it is a battle against them, on bare ground: no garrison, town or fort bonus. Flags hold
 * regiments only while REGIMENTS_ENABLED, so this is never true with the feature off.
 */
export const isFlagHeldFrontierTile = (tile: FrontierDefenceTile | undefined): boolean =>
  tile?.ownershipState === "FRONTIER" && Boolean(tile.ownerId) && tile.muster?.ownerId === tile.ownerId && (tile.muster?.regiments?.length ?? 0) > 0;

/** FRONTIER ground nobody holds (no hold window, no flag of regiments): an ATTACK on it is a guaranteed capture with no combat roll. */
export const isUndefendedFrontierTile = (tile: FrontierDefenceTile | undefined, nowMs: number): boolean =>
  tile?.ownershipState === "FRONTIER" && !isCaptureHoldActive(tile, nowMs) && !isFlagHeldFrontierTile(tile);

/**
 * Targets where committing manpower above the attack floor scales the odds
 * (commitOddsMultiplier): SETTLED ground, plus a FRONTIER tile inside its
 * hold window or under a flag of regiments -- the only FRONTIER ground that
 * is fought over at all. Plain FRONTIER is a guaranteed capture, so extra
 * commitment there buys nothing.
 */
export const isCommitOddsEligibleTarget = (tile: FrontierDefenceTile | undefined, nowMs: number): boolean =>
  tile?.ownershipState === "SETTLED" || isCaptureHoldActive(tile, nowMs) || isFlagHeldFrontierTile(tile);

/**
 * The commitment a muster flag's attack carries into `tile`, or undefined
 * when commitment can't change the odds there. A flag's commitManpower is
 * chosen against the generic MUSTER_ATTACK_COST floor for any non-SETTLED
 * target (commit tab, March To sheet), but a held tile's real floor is the
 * cheaper FRONTIER_ATTACK_MUSTER_COST -- so keep the chosen effort ratio
 * (Normal 1x, Double 2x) instead of sending the raw amount, which would
 * silently turn a default flag into 4x odds.
 */
export const flagCommitForTarget = (
  tile: FrontierDefenceTile | undefined,
  flagCommit: number | undefined,
  nowMs: number
): number | undefined => {
  if (!flagCommit || !isCommitOddsEligibleTarget(tile, nowMs)) return undefined;
  if (tile?.ownershipState === "SETTLED") return flagCommit;
  return Math.max(FRONTIER_ATTACK_MUSTER_COST, Math.round((flagCommit * FRONTIER_ATTACK_MUSTER_COST) / MUSTER_ATTACK_COST));
};

/**
 * Highest effort an ADVANCE flag can carry, as a multiple of each target's
 * floor -- the Double preset. An ADVANCE flag's commitment is a ratio over
 * MUSTER_ATTACK_COST, so anything above this (e.g. an old absolute value)
 * is clamped rather than turned into an ever-larger hoard per attack.
 */
export const ADVANCE_MAX_EFFORT_MULTIPLIER = 2;

/**
 * The commitment an ADVANCE flag's auto-attack carries into `tile`, whose
 * own floor is `required`. An ADVANCE flag has no fixed target, so its
 * effort (Set Advance's Normal / Extra / Double sheet) is chosen against
 * the generic MUSTER_ATTACK_COST floor and kept as a ratio for every target
 * it picks -- otherwise "Double" (120) against a 150-manpower Palisade would
 * clamp back up to the floor and buy nothing. The ratio is capped at
 * ADVANCE_MAX_EFFORT_MULTIPLIER, and the amount at `maxCommit` (the player's
 * manpower cap: the flag grows to fit, see musterCapLevelToFit) but never
 * below `required`.
 */
export const advanceFlagCommitForTarget = (
  tile: { ownershipState?: string | undefined; captureHoldUntil?: number | undefined } | undefined,
  flagCommit: number | undefined,
  required: number,
  maxCommit: number,
  nowMs: number
): number | undefined => {
  const commit = flagCommit ? Math.min(flagCommit, MUSTER_ATTACK_COST * ADVANCE_MAX_EFFORT_MULTIPLIER) : undefined;
  if (tile?.ownershipState !== "SETTLED") return flagCommitForTarget(tile, commit, nowMs);
  if (!commit) return undefined;
  const scaled = Math.round((commit * required) / MUSTER_ATTACK_COST);
  return Math.max(required, Math.min(scaled, maxCommit));
};
