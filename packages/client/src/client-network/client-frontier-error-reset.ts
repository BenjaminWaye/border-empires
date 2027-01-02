import { COMBAT_LOCK_MS } from "@border-empires/shared";
import { clearMusterTransitForAttack } from "../client-muster-transit/client-muster-transit.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import type { ClientState } from "../client-state/client-state.js";

// Split out of client-network.ts's ERROR handler (over the repo's 500-line
// growth cap): tears down this client's single in-flight frontier action
// after the server rejected it.
export const resetFrontierActionStateAfterError = (
  state: ClientState,
  input: {
    errorCode: string;
    cooldownRemainingMs: unknown;
    failedCurrentKey: string;
    failedTargetKey: string;
    clearLateFrontierAck: (tileKey: string) => void;
  }
): void => {
  const { errorCode, failedCurrentKey, failedTargetKey } = input;
  const failedAction = state.actionCurrent;
  // An EXPAND's manpower comes off the gauge at send (client-queue-logic.ts); the server charges only an accepted
  // one (runtime-frontier-command.ts), and a refusal brings no player update. Without this the gauge read short
  // until the next one: first-15 playtest round 3 saw Expand To "take" 10 manpower and then be refused.
  // Only this client's own unaccepted send (it carries a commandId), never an order resumed from a reconnect.
  // The refund is exactly what that send took: its target tile's distance price (expandManpowerCharged).
  if (failedAction?.actionType === "EXPAND" && failedAction.commandId !== undefined && !state.actionAcceptedAck) state.manpower += failedAction.expandManpowerCharged ?? 0;
  state.capture = undefined;
  if (state.pendingCombatReveal?.targetKey === failedCurrentKey) state.pendingCombatReveal = undefined;
  state.actionInFlight = false;
  state.actionAcceptedAck = false;
  state.combatStartAck = false;
  state.actionAcceptTimeoutHandledAt = 0;
  state.actionStartedAt = 0;
  state.actionTargetKey = "";
  state.actionCurrent = undefined;
  // A muster-funded attack keeps its flag's transit entry (now in "locked"
  // phase) until its combat result arrives -- which a rejected command never
  // gets. Left behind, findClosestMuster skips the flag as busy, so the next
  // attack from it parks as "mustering" while the flag keeps filling past
  // what's needed, until the 30s orphan prune in fireDueMusterTransits
  // finally frees it (seen as mustering 70/60 climbing to 120+).
  if (failedAction) clearMusterTransitForAttack(state, failedAction.commandId, failedAction);
  input.clearLateFrontierAck(failedCurrentKey);
  input.clearLateFrontierAck(failedTargetKey);
  if (errorCode === "ATTACK_COOLDOWN" || errorCode === "DOCK_COOLDOWN") {
    const cooldownBackoffMs =
      typeof input.cooldownRemainingMs === "number" && Number.isFinite(input.cooldownRemainingMs)
        ? Math.max(0, input.cooldownRemainingMs)
        : COMBAT_LOCK_MS;
    if (failedCurrentKey) state.frontierSyncWaitUntilByTarget.set(failedCurrentKey, Date.now() + cooldownBackoffMs);
    if (failedTargetKey) state.frontierSyncWaitUntilByTarget.set(failedTargetKey, Date.now() + cooldownBackoffMs);
  }
  if (errorCode === "LOCKED") {
    if (failedCurrentKey) state.frontierSyncWaitUntilByTarget.set(failedCurrentKey, Date.now() + 12_000);
    if (failedTargetKey) state.frontierSyncWaitUntilByTarget.set(failedTargetKey, Date.now() + 12_000);
  }
};

/**
 * A queued attack refused because the player's own flag got to the tile first: nothing to tell them. Two of their
 * flags crossing paths raised "Action blocked" with no button pressed (fast playtest run 5, pt-predator). Reads only
 * fights the server has confirmed: the refused attack itself is still in the in-flight fields at this point.
 */
export const ownFightHoldsTile = (
  state: Pick<ClientState, "outgoingMusterAttacksByTile" | "detachedAttacksByCommandId">,
  errorCode: string,
  targetKey: string,
  nowMs = Date.now()
): boolean => {
  if (errorCode !== "LOCKED" || !targetKey) return false;
  const flagFight = state.outgoingMusterAttacksByTile.get(targetKey);
  if (flagFight && !flagFight.isExpand && flagFight.resolvesAt > nowMs) return true;
  return [...state.detachedAttacksByCommandId.values()].some((attack) => `${attack.targetX},${attack.targetY}` === targetKey && attack.resolvesAt > nowMs);
};

/** On the target of an attack the server refused because an enemy is attacking its launch tile. */
export const ATTACK_NOT_SENT_LABEL = "Attack not sent · launch tile under attack";

/**
 * Marks that target on the map. The popup alone was gone at once, replaced by an expansion's, and the player waited for
 * a result that never came (fast playtest run 14, pt-warlord). LOCKED covers other reasons too, hence the message.
 */
export const markRefusedAttack = (state: Pick<ClientState, "tiles" | "me">, errorMessage: string, targetKey: string): void => {
  const tile = /launch tile is under attack/i.test(errorMessage) && targetKey ? state.tiles.get(targetKey) : undefined;
  if (tile?.ownerId && tile.ownerId !== state.me) showActionMarker(tile.x, tile.y, ATTACK_NOT_SENT_LABEL);
};

/** A refused attack or claim that raises "Action blocked": marks its target on the map too, unless the player's own fight holds that tile. */
export const refusalNeedsAlert = (state: Parameters<typeof ownFightHoldsTile>[0] & Parameters<typeof markRefusedAttack>[0], errorCode: string, errorMessage: string, targetKey: string): boolean => {
  if (ownFightHoldsTile(state, errorCode, targetKey)) return false;
  // The player's march won the tile while their own order for it still waited: "No enemy holds that land now" came up at
  // the moment of victory (six-player playtest 2027-01-02, pt-predator).
  if (errorCode === "ATTACK_TARGET_INVALID" && state.tiles.get(targetKey)?.ownerId === state.me) return false;
  markRefusedAttack(state, errorMessage, targetKey);
  return true;
};
