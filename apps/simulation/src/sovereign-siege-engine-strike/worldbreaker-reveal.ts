import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_ENGINE_REVEAL_RADIUS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS
} from "@border-empires/game-domain";
import type { PendingTemporaryReveal, TemporaryRevealRuntimeInput } from "../temporary-reveal-tick/temporary-reveal-tick.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type WorldbreakerRevealInput = Pick<
  TemporaryRevealRuntimeInput,
  "pendingTemporaryReveals" | "visibilityCoverage" | "visionTransitionCallbacks" | "emitEvent"
> & {
  /** Saves a tile in sight to the viewer's fog memory now, not only when it leaves sight. */
  rememberTile?: (viewerId: string, tileKey: string) => void;
  /** An engine landed a shot: every player keeps it in fog from now on (fired-siege-engines.ts). */
  noteFiredEngine?: (tileKey: string) => void;
};

/**
 * A Worldbreaker Shot can be aimed into fog, so the shooter gets a live look
 * around the target from the moment the shot is accepted until
 * REVEAL_TTL after impact: they watch the shell land and see the crater.
 * It is the waystation VISION look's mechanism (a temporary reveal that
 * tickTemporaryReveals expires), so it is never persisted. Returns the queued
 * look so a shot that fizzles can take it back (revokeWorldbreakerReveal).
 */
export const grantWorldbreakerReveal = (
  input: WorldbreakerRevealInput,
  playerId: string,
  targetX: number,
  targetY: number,
  now: number,
  commandId: string
): PendingTemporaryReveal => {
  const cellKeys = input.visibilityCoverage.addTemporaryRevealCells(
    playerId,
    targetX,
    targetY,
    SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
    input.visionTransitionCallbacks
  );
  const reveal: PendingTemporaryReveal = {
    kind: "worldbreaker-shot",
    tileKey: simulationTileKey(targetX, targetY),
    playerId,
    expiresAt: now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS,
    cellKeys
  };
  input.pendingTemporaryReveals.push(reveal);
  // The fanout sends the newly visible tiles on a TILE_DELTA_BATCH: an empty one flushes them now.
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [] });
  return reveal;
};

/**
 * Firing gives the engine away (owner ask 2026-12-23): every other House gets
 * a live look at it from the moment the shot is accepted until REVEAL_TTL
 * after impact, so they see it charge and know where to strike back. After
 * that it stays on their map in fog, as last seen, for the rest of the game:
 * the fog memory (remembered-tiles-store.ts) is saved in snapshots and never
 * evicts it. fired-siege-engines.ts puts it back for anyone missing it (late
 * joiners, a crash or restart). Same
 * temporary mechanism as the shooter's look, one entry per House; kept if the
 * shot fizzles, since the whole world was already told of it.
 */
export const grantWorldbreakerEngineReveal = (
  input: WorldbreakerRevealInput,
  playerIds: Iterable<string>,
  casterId: string,
  engineX: number,
  engineY: number,
  now: number,
  commandId: string
): void => {
  const expiresAt = now + SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS;
  for (const playerId of playerIds) {
    if (playerId === casterId) continue;
    const cellKeys = input.visibilityCoverage.addTemporaryRevealCells(
      playerId,
      engineX,
      engineY,
      SOVEREIGN_SIEGE_ENGINE_STRIKE_ENGINE_REVEAL_RADIUS,
      input.visionTransitionCallbacks
    );
    // The Insurgents have no sight to add to.
    if (cellKeys.length === 0) continue;
    input.rememberTile?.(playerId, simulationTileKey(engineX, engineY));
    // The House is part of the key so each expiry flush gets its own command id.
    input.pendingTemporaryReveals.push({ kind: "worldbreaker-shot", tileKey: `${simulationTileKey(engineX, engineY)}:${playerId}`, playerId, expiresAt, cellKeys });
    input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `worldbreaker-engine-reveal:${commandId}:${playerId}`, playerId, tileDeltas: [] });
  }
};

/** A shot that fizzled (its engine was lost while it charged) takes its look back at once. */
export const revokeWorldbreakerReveal = (input: WorldbreakerRevealInput, reveal: PendingTemporaryReveal, commandId: string): void => {
  const index = input.pendingTemporaryReveals.indexOf(reveal);
  if (index < 0) return;
  input.pendingTemporaryReveals.splice(index, 1);
  input.visibilityCoverage.removeTemporaryRevealCells(reveal.playerId, reveal.cellKeys, input.visionTransitionCallbacks);
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId: reveal.playerId, tileDeltas: [] });
};
