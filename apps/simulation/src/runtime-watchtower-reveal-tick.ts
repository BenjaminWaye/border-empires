import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { WATCHTOWER_REVEAL_RADIUS, WATCHTOWER_REVEAL_TTL_MS } from "@border-empires/shared";
import type { SimulationTileWireDelta } from "./runtime-types.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "./visibility-coverage-cache.js";

/**
 * A queued temporary reveal: a watchtower pulse, a waystation VISION look, an AI envoy's look (ai-envoy-reveal.ts)
 * or a Worldbreaker Shot's look at its target (sovereign-siege-engine-strike/worldbreaker-reveal.ts).
 * `cellKeys` are the exact cells covered when it was added; expiry removes
 * those, so a mountain created or removed in range meanwhile can't leave a
 * cell counted forever (permanent sight) or fog someone else's.
 */
export type PendingWatchtowerReveal = { kind: "watchtower" | "waystation-vision" | "envoy-contact" | "worldbreaker-shot"; tileKey: string; playerId: string; expiresAt: number; cellKeys: readonly string[] };

export type WatchtowerRevealRuntimeInput = {
  now: () => number;
  tiles: Map<string, DomainTileState>;
  pendingWatchtowerReveals: PendingWatchtowerReveal[];
  visibilityCoverage: Pick<VisibilityCoverageTracker, "addTemporaryRevealCells" | "removeTemporaryRevealCells">;
  visionTransitionCallbacks: VisibilityTransitionCallbacks;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  emitEvent: (event: SimulationEvent) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
};

/**
 * Activates a dormant watchtower the first time a player expands onto its
 * tile: flips it to activated, grants that player a one-time temporary
 * vision footprint over the surrounding WATCHTOWER_REVEAL_RADIUS area (via
 * the same enter/leave callback plumbing normal territory vision uses, so
 * the existing FOG-of-war delta broadcast picks it up automatically), and
 * queues its expiry for tickWatchtowerReveals. No-op if the tile has no
 * watchtower or it was already activated (one-time only, never re-fires).
 */
export const activateWatchtowerAt = (
  input: WatchtowerRevealRuntimeInput,
  targetKey: string,
  x: number,
  y: number,
  playerId: string,
  commandId: string
): void => {
  const tile = input.tiles.get(targetKey);
  if (!tile?.watchtower || tile.watchtower.activated) return;
  const revealUntil = input.now() + WATCHTOWER_REVEAL_TTL_MS;
  const updated: DomainTileState = { ...tile, watchtower: { activated: true, activatedByPlayerId: playerId, revealUntil } };
  input.replaceTileState(targetKey, updated, commandId);
  input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId, playerId, tileDeltas: [input.tileDeltaFromState(updated)] });
  const cellKeys = input.visibilityCoverage.addTemporaryRevealCells(playerId, x, y, WATCHTOWER_REVEAL_RADIUS, input.visionTransitionCallbacks);
  input.pendingWatchtowerReveals.push({ kind: "watchtower", tileKey: targetKey, playerId, expiresAt: revealUntil, cellKeys });
};

/** Expires queued temporary reveals (watchtower pulses, waystation VISION looks) whose window has elapsed. */
export const tickWatchtowerReveals = (input: WatchtowerRevealRuntimeInput, nowMs: number): void => {
  if (input.pendingWatchtowerReveals.length === 0) return;
  const remaining: PendingWatchtowerReveal[] = [];
  for (const entry of input.pendingWatchtowerReveals) {
    if (entry.expiresAt > nowMs) {
      remaining.push(entry);
      continue;
    }
    input.visibilityCoverage.removeTemporaryRevealCells(entry.playerId, entry.cellKeys, input.visionTransitionCallbacks);
    const tile = entry.kind === "watchtower" ? input.tiles.get(entry.tileKey) : undefined;
    if (tile?.watchtower?.revealUntil) {
      const cleared: DomainTileState = { ...tile, watchtower: { ...tile.watchtower, revealUntil: undefined } };
      input.replaceTileState(entry.tileKey, cleared);
      input.emitEvent({
        eventType: "TILE_DELTA_BATCH",
        commandId: `watchtower-expire:${entry.tileKey}:${nowMs}`,
        playerId: entry.playerId,
        tileDeltas: [input.tileDeltaFromState(cleared)]
      });
    } else if (entry.kind !== "watchtower") {
      // A waystation or envoy look has no tile to update, but the fanout only sends the
      // FOG edges above on a TILE_DELTA_BATCH: an empty one flushes them now.
      input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `${entry.kind}-expire:${entry.tileKey}:${nowMs}`, playerId: entry.playerId, tileDeltas: [] });
    }
  }
  input.pendingWatchtowerReveals.length = 0;
  input.pendingWatchtowerReveals.push(...remaining);
};
