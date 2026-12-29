import { appendPlayerEventLogEntry, type DomainTileState } from "@border-empires/game-domain";
import { isHumanFlagOwner } from "./muster-advance-clear.js";
import type { MusterTickInput } from "./runtime-muster-tick.js";
import { incrementMusterMarchCounter } from "./muster-march-metrics.js";

// Route ranking and march-ending helpers for runtime-muster-march.ts, split
// out to keep that file under the line cap.

// offPath: the candidate lies outside the band around the traced march path
// (muster-march-path-band.ts), or, for empty land, off the path itself. Ranked first, so it only wins when nothing on
// the path can be taken -- a fallback for getting round a blocked path.
export type MarchRouteScore = { offPath: boolean; routeLength: number; hitsSettled: boolean; remainingToTarget: number; lineDeviation: number };

// Floating-point slack for comparing lineDeviation values.
const LINE_DEVIATION_EPSILON = 1e-9;

/** True when route `a` strictly beats `b` under MARCH's straightest-route ranking. */
export const isStraighterRoute = (a: MarchRouteScore, b: MarchRouteScore): boolean => {
  if (a.offPath !== b.offPath) return !a.offPath;
  if (a.routeLength !== b.routeLength) return a.routeLength < b.routeLength;
  if (a.remainingToTarget !== b.remainingToTarget) return a.remainingToTarget < b.remainingToTarget;
  if (Math.abs(a.lineDeviation - b.lineDeviation) > LINE_DEVIATION_EPSILON) return a.lineDeviation < b.lineDeviation;
  return a.hitsSettled !== b.hitsSettled && !a.hitsSettled;
};

/**
 * Ends a march by switching the flag back to HOLD and telling the client.
 * `reason` only labels the tile-delta batch: "complete" when the target is
 * ours, "stopped-short" when it can never be reached (see below).
 */
export const endMarch = (
  input: MusterTickInput,
  musterTile: DomainTileState,
  originKey: string,
  playerId: string,
  reason: "complete" | "stopped-short"
): void => {
  const { targetX, targetY, ...restMuster } = musterTile.muster!;
  // A march that can never get there says so (round 2, pt-oldphone: three Go presses, the flag back on Hold each
  // time with no word why). The client shows the reason and won't offer the same march from this flag again.
  const stopped = reason === "stopped-short" && targetX !== undefined && targetY !== undefined ? { marchStopped: { x: targetX, y: targetY, at: input.nowMs } } : {};
  if (reason === "stopped-short") incrementMusterMarchCounter("stoppedShort");
  // A march that took its target holds where it is, keeping what it holds (its refill pauses, muster-fill-pause.ts): it awaits new orders or Clear
  // (owner 2026-12-09) instead of slipping back to a plain Hold with no word.
  // Human flags only, like the ADVANCE path: an AI planner gives its flags new orders on its own.
  const awaiting = reason === "complete" && isHumanFlagOwner(input, playerId) ? { awaitingOrders: { at: input.nowMs, ...(targetX !== undefined && targetY !== undefined ? { x: targetX, y: targetY } : {}) } } : {};
  const clearedTile: DomainTileState = {
    ...musterTile,
    muster: { ...restMuster, mode: "HOLD", ...stopped, ...awaiting }
  };
  input.replaceTileState(originKey, clearedTile);
  input.emitEvent({
    eventType: "TILE_DELTA_BATCH",
    commandId: `muster-march-${reason}:${playerId}:${originKey}:${input.nowMs}`,
    playerId,
    tileDeltas: [input.tileDeltaFromState(clearedTile)]
  });
  input.advanceCooldowns.delete(originKey);
  const player = awaiting.awaitingOrders && targetX !== undefined && targetY !== undefined ? input.players.get(playerId) : undefined;
  if (!player) return;
  appendPlayerEventLogEntry(player, {
    type: "MARCH_COMPLETE",
    text: `Reached (${targetX}, ${targetY}). The flag at (${musterTile.x}, ${musterTile.y}) awaits orders.`,
    occurredAt: input.nowMs,
    x: musterTile.x,
    y: musterTile.y
  });
  input.emitPlayerStateUpdate({ commandId: `muster-march-complete:${playerId}:${originKey}:${input.nowMs}`, playerId });
};
