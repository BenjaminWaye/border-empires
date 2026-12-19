import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS
} from "@border-empires/game-domain";
import type { PendingWatchtowerReveal, WatchtowerRevealRuntimeInput } from "../runtime-watchtower-reveal-tick.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type WorldbreakerRevealInput = Pick<
  WatchtowerRevealRuntimeInput,
  "pendingWatchtowerReveals" | "visibilityCoverage" | "visionTransitionCallbacks" | "emitEvent"
>;

/**
 * A Worldbreaker Shot can be aimed into fog, so the shooter gets a live look
 * around the target from the moment the shot is accepted until
 * REVEAL_TTL after impact: they watch the shell land and see the crater.
 * It is the waystation VISION look's mechanism (a temporary reveal that
 * tickWatchtowerReveals expires), so it is never persisted. Returns the queued
 * look so a shot that fizzles can take it back (revokeWorldbreakerReveal).
 */
export const grantWorldbreakerReveal = (
  input: WorldbreakerRevealInput,
  playerId: string,
  targetX: number,
  targetY: number,
  now: number,
  commandId: string
): PendingWatchtowerReveal => {
  const cellKeys = input.visibilityCoverage.addTemporaryRevealCells(
    playerId,
    targetX,
    targetY,
    SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
    input.visionTransitionCallbacks
  );
  const reveal: PendingWatchtowerReveal = {
    kind: "worldbreaker-shot",
    tileKey: simulationTileKey(targetX, targetY),
    playerId,
    expiresAt: now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS,
    cellKeys
  };
  input.pendingWatchtowerReveals.push(reveal);
  // The fanout sends the newly visible tiles on a TILE_DELTA_BATCH: an empty one flushes them now.
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [] });
  return reveal;
};

/** A shot that fizzled (its engine was lost while it charged) takes its look back at once. */
export const revokeWorldbreakerReveal = (input: WorldbreakerRevealInput, reveal: PendingWatchtowerReveal, commandId: string): void => {
  const index = input.pendingWatchtowerReveals.indexOf(reveal);
  if (index < 0) return;
  input.pendingWatchtowerReveals.splice(index, 1);
  input.visibilityCoverage.removeTemporaryRevealCells(reveal.playerId, reveal.cellKeys, input.visionTransitionCallbacks);
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: reveal.playerId, tileDeltas: [] });
};
