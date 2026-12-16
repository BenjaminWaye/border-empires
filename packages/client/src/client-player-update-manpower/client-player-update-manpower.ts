import type { ExpandPriceAnchor } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export type PlayerUpdateManpowerState = Pick<
  ClientState,
  | "manpower"
  | "manpowerCap"
  | "manpowerRegenPerMinute"
  | "logisticsThroughputPerMinute"
  | "expandManpowerCost"
  | "expandPriceAnchors"
  | "expandDistanceCostMult"
  | "settleManpowerCost"
  | "instantGarrisonsRemaining"
  | "nextManpowerBatchAmount"
  | "nextManpowerBatchAmountAt"
  | "manpowerSyncedAt"
  | "devQueueManpowerReservedTileKeys"
>;

/**
 * Tiles whose queued entry already holds its manpower on the server. A
 * queued garrison holding none waits in the client queue until the server
 * reserves it from the next refill batch. Undefined when the message has no
 * devQueue (keep the last known set).
 */
export const devQueueManpowerReservedTileKeys = (devQueue: unknown): Set<string> | undefined => {
  if (!Array.isArray(devQueue)) return undefined;
  const keys = new Set<string>();
  for (const entry of devQueue) {
    if (typeof entry !== "object" || entry === null) continue;
    const { tileKey, manpowerReserved } = entry as Partial<Record<"tileKey" | "manpowerReserved", unknown>>;
    if (manpowerReserved === true && typeof tileKey === "string") keys.add(tileKey);
  }
  return keys;
};

/**
 * PLAYER_UPDATE's `expandPriceAnchors`, or undefined when the field is not a
 * list (keep the last known anchors). Entries without finite x/y are dropped.
 */
export const expandPriceAnchorsFromMessage = (value: unknown): ExpandPriceAnchor[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const anchors: ExpandPriceAnchor[] = [];
  for (const entry of value) {
    if (typeof entry !== "object" || entry === null) continue;
    const { x, y } = entry as Partial<Record<"x" | "y", unknown>>;
    if (typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)) anchors.push({ x, y });
  }
  return anchors;
};

// PLAYER_UPDATE's manpower numbers (pool, cap, regen, logistics and the
// EXPAND pricing inputs). A field the message omits keeps its last value.
export const applyPlayerUpdateManpowerFields = (state: PlayerUpdateManpowerState, msg: Record<string, unknown>, nowMs: number = Date.now()): void => {
  const numberOr = (value: unknown, fallback: number): number => (typeof value === "number" ? value : fallback);
  if (typeof msg.nextManpowerBatchAmount === "number") {
    state.nextManpowerBatchAmount = msg.nextManpowerBatchAmount;
    state.nextManpowerBatchAmountAt = nowMs;
  }
  if (typeof msg.manpower === "number") state.manpowerSyncedAt = nowMs;
  state.manpower = numberOr(msg.manpower, state.manpower);
  state.manpowerCap = numberOr(msg.manpowerCap, state.manpowerCap);
  state.manpowerRegenPerMinute = numberOr(msg.manpowerRegenPerMinute, state.manpowerRegenPerMinute);
  state.logisticsThroughputPerMinute = numberOr(msg.logisticsThroughputPerMinute, state.logisticsThroughputPerMinute);
  state.expandManpowerCost = numberOr(msg.expandManpowerCost, state.expandManpowerCost);
  state.expandPriceAnchors = expandPriceAnchorsFromMessage(msg.expandPriceAnchors) ?? state.expandPriceAnchors;
  if (typeof msg.expandDistanceCostMult === "number" && Number.isFinite(msg.expandDistanceCostMult)) state.expandDistanceCostMult = msg.expandDistanceCostMult;
  state.settleManpowerCost = numberOr(msg.settleManpowerCost, state.settleManpowerCost);
  state.instantGarrisonsRemaining = numberOr(msg.instantGarrisonsRemaining, state.instantGarrisonsRemaining);
  state.devQueueManpowerReservedTileKeys = devQueueManpowerReservedTileKeys(msg.devQueue) ?? state.devQueueManpowerReservedTileKeys;
};

/**
 * INIT's manpower pool, cap, regen and next-batch amount. Unlike PLAYER_UPDATE,
 * INIT always describes the whole pool, so a missing next-batch amount clears
 * the old one. Lifted out of client-network-init-message.ts.
 */
export const applyInitManpowerFields = (
  state: Pick<ClientState, "manpower" | "manpowerCap" | "manpowerRegenPerMinute" | "nextManpowerBatchAmount" | "manpowerSyncedAt">,
  player: Record<string, unknown>,
  nowMs: number = Date.now()
): void => {
  state.manpower = (player.manpower as number | undefined) ?? state.manpower;
  state.manpowerCap = (player.manpowerCap as number | undefined) ?? state.manpowerCap;
  state.nextManpowerBatchAmount = typeof player.nextManpowerBatchAmount === "number" ? player.nextManpowerBatchAmount : undefined;
  state.manpowerRegenPerMinute = (player.manpowerRegenPerMinute as number | undefined) ?? state.manpowerRegenPerMinute;
  if (typeof player.manpower === "number") state.manpowerSyncedAt = nowMs;
};
