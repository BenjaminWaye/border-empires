// A flag's own orders can spend its manpower while the company of the player's direct attack is still walking to the
// front, so the server refuses the attack (INSUFFICIENT_MUSTER). Fast playtest run 4: two of six players lost their
// order that way, one with 873 manpower in the pool. The order goes back to waiting on its flag instead; the server
// holds the flag's own search meanwhile (apps/simulation muster-own-order-hold.ts). After MAX_REQUEUES in a row the
// refusal is shown as before.
import { resetFrontierActionStateAfterError } from "../client-network/client-frontier-error-reset.js";
import { noteFlagBusy } from "../client-muster-transit/client-flag-busy.js";
import type { ClientState } from "../client-state/client-state.js";

export const MAX_REQUEUES = 3;
/** Refusals further apart than this belong to different orders on the same tile. */
const REQUEUE_WINDOW_MS = 5 * 60_000;
/** Bounded: one entry per refused target, dropped once its window has passed. */
const requeuesByTarget = new Map<string, { count: number; at: number }>();

export type RequeueDeps = {
  /** The command the refusal names. Another one than the order in the slot is a late answer to an earlier order. */
  refusedCommandId?: unknown;
  keyFor: (x: number, y: number) => string;
  sendGameMessage: (payload: unknown) => unknown;
  pushFeed: (message: string, type: "combat", severity: "info") => void;
  clearOptimisticTileState: (tileKey: string, revert: boolean) => void;
  clearLateFrontierAck: (tileKey: string) => void;
  processActionQueue: () => void;
  renderHud: () => void;
};

/** True when the refused attack went back to waiting on its flag, so nothing is shown as failed. */
export const requeueUnfundedAttack = (state: ClientState, errorCode: string, deps: RequeueDeps, nowMs = Date.now()): boolean => {
  const refused = state.actionCurrent;
  if (errorCode !== "INSUFFICIENT_MUSTER" || !refused?.commandId || refused.actionType !== "ATTACK") return false;
  if (typeof deps.refusedCommandId === "string" && deps.refusedCommandId !== refused.commandId) return false;
  const transit = state.musterTransitByCommand.get(refused.commandId);
  if (!transit) return false;
  const flagKey = deps.keyFor(transit.musterX, transit.musterY);
  const flag = state.tiles.get(flagKey);
  if (flag?.muster?.ownerId !== state.me) return false;
  noteFlagBusy(flag, transit.manpower, nowMs);
  const targetKey = deps.keyFor(refused.x, refused.y);
  for (const [key, entry] of requeuesByTarget) if (nowMs - entry.at > REQUEUE_WINDOW_MS) requeuesByTarget.delete(key);
  const count = (requeuesByTarget.get(targetKey)?.count ?? 0) + 1;
  if (count > MAX_REQUEUES) {
    requeuesByTarget.delete(targetKey);
    return false;
  }
  requeuesByTarget.set(targetKey, { count, at: nowMs });
  resetFrontierActionStateAfterError(state, { errorCode, cooldownRemainingMs: undefined, failedCurrentKey: targetKey, failedTargetKey: targetKey, clearLateFrontierAck: deps.clearLateFrontierAck });
  deps.clearOptimisticTileState(targetKey, true);
  state.queuedTargetKeys.delete(targetKey);
  if (!state.pendingMusterAttacks.some((entry) => entry.targetX === refused.x && entry.targetY === refused.y)) {
    state.pendingMusterAttacks.push({ targetX: refused.x, targetY: refused.y, fromX: transit.marchToX, fromY: transit.marchToY, musterTileKey: flagKey, queuedAt: nowMs });
  }
  // The flag ticks every second while an attack waits on it (parkOrReuseMusterFlagForAttack).
  deps.sendGameMessage({ type: "WATCH_MUSTER", x: transit.musterX, y: transit.musterY });
  deps.pushFeed(`Attack on (${refused.x}, ${refused.y}) waits for its flag to refill`, "combat", "info");
  deps.processActionQueue();
  deps.renderHud();
  return true;
};
