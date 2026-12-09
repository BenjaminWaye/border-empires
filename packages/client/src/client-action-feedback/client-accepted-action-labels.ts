// The one short state line a player sees once the server has accepted an order (playtest Run 6, day 6:
// "systems change silently"). Each line goes up as a map marker (client-action-markers.ts) only on a server
// message: ACTION_ACCEPTED for an attack or a claim, the server's tile update for a flag, TRUCE_REQUESTED
// for a truce. Never when the order is sent (no optimistic acks).
import { isMusterAdvanceCommandId } from "../client-siege-tracking/client-siege-tracking.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";

export const ACCEPTED_ACTION_LABELS = {
  ATTACK: "Attack sent",
  EXPAND: "Expanding",
  TRUCE_OFFER: "Truce offered",
  SET_MUSTER: "Flag raised",
  CLEAR_MUSTER: "Flag disbanded",
  /** The land's owner sent an ally's flag home. */
  CLEAR_ALLY_MUSTER: "Flag sent home"
} as const;

type Point = { x: number; y: number };

/** The line for an accepted ATTACK or EXPAND; none for one the player didn't order by hand (Expand To, a flag's auto-fire). */
export const frontierAcceptedLabel = (actionType: unknown, silent: boolean): string | undefined => {
  if (silent) return undefined;
  if (actionType === "ATTACK") return ACCEPTED_ACTION_LABELS.ATTACK;
  if (actionType === "EXPAND") return ACCEPTED_ACTION_LABELS.EXPAND;
  return undefined;
};

/**
 * Whether an accepted frontier action stays quiet. A waypoint-driven neutral EXPAND keeps the silent flag set
 * at dispatch, so it doesn't pop the big overlay when the server confirms acceptance; a flag's own auto-fire
 * (muster advance) is silent too.
 */
export const acceptedFrontierSilence = (
  capture: { silent?: boolean; target: Point } | undefined,
  target: Point,
  commandId: unknown
): { silent: boolean; fromMusterAdvance: boolean } => {
  const fromMusterAdvance = isMusterAdvanceCommandId(commandId);
  const wasSilent = Boolean(capture?.silent && capture.target.x === target.x && capture.target.y === target.y);
  return { silent: wasSilent || fromMusterAdvance, fromMusterAdvance };
};

/** Puts the accepted ATTACK/EXPAND's line on its target tile. */
export const announceFrontierAccepted = (target: Point, actionType: unknown, silent: boolean): void => {
  const label = frontierAcceptedLabel(actionType, silent);
  if (label) showActionMarker(target.x, target.y, label);
};
