// The server refused a build, removal or garrison because every development slot was busy: the client's own slot
// count was stale. Nothing is wrong with the order, so it goes back in the queue instead of failing on the player.
import { queueDevelopmentAction } from "../client-development-queue/client-development-queue.js";
import type { ClientState } from "../client-state/client-state.js";

type QueueDeps = Parameters<typeof queueDevelopmentAction>[2];

export type BusyDevelopmentError = {
  code: string;
  message: string;
  /** The tile the server named. Its rejections of builds name none, so the build last sent is taken instead. */
  tileKey: string | undefined;
};

export type BusyDevelopmentRecoveryDeps = {
  clearOptimisticTileState: (tileKey: string, revert?: boolean) => void;
  clearSettlementProgress: (tileKey: string) => void;
  queue: QueueDeps;
};

// Plain BUILD_INVALID is what the server sends for every structure; the *_BUILD_INVALID codes are older ones.
const isBuildCode = (code: string): boolean => code === "BUILD_INVALID" || code.endsWith("_BUILD_INVALID");

/** The tile a refusal is about: the one named, else the last build (or removal) sent, else the last garrison. */
export const refusedDevelopmentTileKey = (state: ClientState, error: Pick<BusyDevelopmentError, "code" | "tileKey">): string => {
  if (error.tileKey) return error.tileKey;
  if (!isBuildCode(error.code) && error.code !== "STRUCTURE_REMOVE_INVALID") return state.latestSettleTargetKey;
  const attempt = state.lastDevelopmentAttempt;
  if (attempt?.kind !== "BUILD") return "";
  const sentRemoval = attempt.payload.type === "REMOVE_STRUCTURE";
  return sentRemoval === (error.code === "STRUCTURE_REMOVE_INVALID") ? attempt.tileKey : "";
};

/** A garrison with no recorded attempt is queued again only on local evidence that one was sent. */
const requeueSettlementWithoutAttempt = (state: ClientState, tileKey: string, deps: BusyDevelopmentRecoveryDeps): boolean => {
  const tile = state.tiles.get(tileKey);
  const sent = state.latestSettleTargetKey === tileKey || state.settleProgressByTile.has(tileKey) || state.queuedDevelopmentDispatchPending;
  if (!sent || !tile || tile.ownerId !== state.me || tile.ownershipState !== "FRONTIER") return false;
  deps.clearOptimisticTileState(tileKey, true);
  deps.clearSettlementProgress(tileKey);
  state.queuedDevelopmentDispatchPending = false;
  return queueDevelopmentAction(state, { kind: "SETTLE", x: tile.x, y: tile.y, tileKey, label: `Garrison at (${tile.x}, ${tile.y})` }, deps.queue);
};

/** True when the refused order is back in the queue (or already there), so there is nothing to tell the player. */
export const recoverBusyDevelopmentAttempt = (state: ClientState, error: BusyDevelopmentError, deps: BusyDevelopmentRecoveryDeps): boolean => {
  if (!error.message.includes("development slots are busy")) return false;
  const settle = error.code === "SETTLE_INVALID";
  if (!settle && !isBuildCode(error.code) && error.code !== "STRUCTURE_REMOVE_INVALID") return false;
  // The server never sends a count, only that none is free: raise the stale local one to the limit.
  state.activeDevelopmentProcessCount = Math.max(state.activeDevelopmentProcessCount ?? 0, state.developmentProcessLimit);
  const tileKey = refusedDevelopmentTileKey(state, error);
  if (!tileKey) return false;
  if (state.developmentQueue.some((entry) => entry.tileKey === tileKey && entry.kind === (settle ? "SETTLE" : "BUILD"))) return true;
  const attempt = state.lastDevelopmentAttempt;
  if (!attempt || attempt.tileKey !== tileKey) return settle && requeueSettlementWithoutAttempt(state, tileKey, deps);
  const stillShown =
    attempt.kind === "SETTLE"
      ? state.settleProgressByTile.has(tileKey)
      : state.tiles.get(tileKey)?.optimisticPending === (attempt.payload.type === "REMOVE_STRUCTURE" ? "structure_remove" : "structure_build");
  if (!stillShown) return false;
  deps.clearOptimisticTileState(tileKey, true);
  if (attempt.kind === "SETTLE") deps.clearSettlementProgress(tileKey);
  state.queuedDevelopmentDispatchPending = false;
  state.lastDevelopmentAttempt = undefined;
  return queueDevelopmentAction(state, attempt, deps.queue);
};
