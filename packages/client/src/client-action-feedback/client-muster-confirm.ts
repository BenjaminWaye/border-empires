// "Flag raised" / "Flag disbanded" once the server's tile update shows the change. SET_MUSTER and CLEAR_MUSTER
// carry no client command id, so (like client-build-confirm.ts) the order is remembered by tile when it is sent
// and confirmed when TILE_DELTA_BATCH brings the tile with the flag there (raised) or gone (disbanded). The
// client never changes a flag on its own, so only the server's tile can confirm. A rejection leaves the tile as
// it was and the entry just expires.
import type { Tile } from "../client-types.js";
import { showActionMarker } from "../client-action-markers/client-action-markers.js";
import { ACCEPTED_ACTION_LABELS } from "./client-accepted-action-labels.js";

/** How long a sent flag order waits for the server's tile update before it is forgotten. */
export const MUSTER_CONFIRM_WAIT_MS = 60_000;

type PendingMuster = { kind: "raise" | "clear"; label: string; until: number; ownerId: string | undefined };
const pending = new Map<string, PendingMuster>();

/** Remembers a flag order the player just sent; `tile` is the tile as it was when sent. */
export const expectMusterConfirmation = (tileKey: string, kind: "raise" | "clear", tile: Tile, me: string, nowMs = Date.now()): void => {
  const allyFlag = kind === "clear" && tile.muster !== undefined && tile.muster.ownerId !== me;
  const label = kind === "raise" ? ACCEPTED_ACTION_LABELS.SET_MUSTER : allyFlag ? ACCEPTED_ACTION_LABELS.CLEAR_ALLY_MUSTER : ACCEPTED_ACTION_LABELS.CLEAR_MUSTER;
  pending.set(tileKey, { kind, label, until: nowMs + MUSTER_CONFIRM_WAIT_MS, ownerId: tile.ownerId });
};

/** After a tile update: confirms each pending flag order whose tile now shows it done. Returns the flag just raised, if any. */
export const confirmMusterOrdersFromTiles = (tileKeys: Iterable<string>, tileAt: (key: string) => Tile | undefined, me: string, nowMs = Date.now()): Tile | undefined => {
  if (pending.size === 0) return undefined;
  let raised: Tile | undefined;
  for (const key of tileKeys) {
    const order = pending.get(key);
    if (!order) continue;
    const tile = tileAt(key);
    if (!tile) continue;
    // The tile changed hands: a flag lost in a capture was not disbanded (the order may have been refused).
    if (tile.ownerId !== order.ownerId) {
      pending.delete(key);
      continue;
    }
    const done = order.kind === "raise" ? tile.muster?.ownerId === me : !tile.muster;
    if (!done || order.until < nowMs) continue;
    pending.delete(key);
    showActionMarker(tile.x, tile.y, order.label, nowMs);
    if (order.kind === "raise") raised = tile;
  }
  for (const [key, order] of pending) if (order.until < nowMs) pending.delete(key);
  return raised;
};

/** Test helper. */
export const resetMusterConfirmations = (): void => pending.clear();
