import type { SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationTileWireDelta } from "../runtime-types.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";

/**
 * A queued temporary reveal: a waystation VISION look, an AI envoy's look (ai-envoy-reveal.ts)
 * or a Worldbreaker Shot's look at its target (sovereign-siege-engine-strike/worldbreaker-reveal.ts).
 * `cellKeys` are the exact cells covered when it was added; expiry removes
 * those, so a mountain created or removed in range meanwhile can't leave a
 * cell counted forever (permanent sight) or fog someone else's.
 */
export type PendingTemporaryReveal = { kind: "waystation-vision" | "envoy-contact" | "worldbreaker-shot"; tileKey: string; playerId: string; expiresAt: number; cellKeys: readonly string[] };

/** The runtime wiring shared by every temporary look (waystation, envoy, Worldbreaker Shot, muster origin). */
export type TemporaryRevealRuntimeInput = {
  now: () => number;
  tiles: Map<string, DomainTileState>;
  pendingTemporaryReveals: PendingTemporaryReveal[];
  visibilityCoverage: Pick<VisibilityCoverageTracker, "addTemporaryRevealCells" | "removeTemporaryRevealCells">;
  visionTransitionCallbacks: VisibilityTransitionCallbacks;
  replaceTileState: (tileKey: string, tile: DomainTileState, commandId?: string) => void;
  emitEvent: (event: SimulationEvent) => void;
  tileDeltaFromState: (tile: DomainTileState) => SimulationTileWireDelta;
};

/** Expires queued temporary reveals whose window has elapsed. */
export const tickTemporaryReveals = (input: TemporaryRevealRuntimeInput, nowMs: number): void => {
  if (input.pendingTemporaryReveals.length === 0) return;
  const remaining: PendingTemporaryReveal[] = [];
  for (const entry of input.pendingTemporaryReveals) {
    if (entry.expiresAt > nowMs) {
      remaining.push(entry);
      continue;
    }
    input.visibilityCoverage.removeTemporaryRevealCells(entry.playerId, entry.cellKeys, input.visionTransitionCallbacks);
    // A look has no tile to update, but the fanout only sends the FOG edges
    // above on a TILE_DELTA_BATCH: an empty one flushes them now.
    input.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: `${entry.kind}-expire:${entry.tileKey}:${nowMs}`, playerId: entry.playerId, tileDeltas: [] });
  }
  input.pendingTemporaryReveals.length = 0;
  input.pendingTemporaryReveals.push(...remaining);
};
