// AI_ENVOY_REVEAL (gateway-issued, never persisted): when a House's
// first-contact card reaches a human player (an AI House's envoy or a human
// House's card alike, so the look tells nothing about who leads it), the
// player gets a short look at that House's border around the tile where they
// met it (shared ai-envoy.ts).
// It is the waystation VISION look's mechanism (a temporary reveal that
// expires with the other temporary looks), with the contact rule checked here:
// the tile must still belong to that House and be in the player's vision
// right now, so an envoy only ever widens a border the player already sees.
import type { DomainTileState } from "@border-empires/game-domain";
import { AI_ENVOY_REVEAL_RADIUS, AI_ENVOY_REVEAL_TTL_MS } from "@border-empires/shared";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";

import { isAiControlledActor } from "../runtime-player-factory.js";
import type { PendingTemporaryReveal } from "../temporary-reveal-tick/temporary-reveal-tick.js";
import type { VisibilityCoverageTracker, VisibilityTransitionCallbacks } from "../visibility-coverage-cache.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export const AI_ENVOY_REVEAL_OUTCOMES = ["granted", "invalid", "not_human", "not_house", "not_owned", "not_visible", "duplicate"] as const;
export type AiEnvoyRevealOutcome = (typeof AI_ENVOY_REVEAL_OUTCOMES)[number];

/** Every outcome is counted, refusals included (sim_ai_envoy_reveal_total). */
export const createAiEnvoyRevealCounters = () => {
  const totals = Object.fromEntries(AI_ENVOY_REVEAL_OUTCOMES.map((outcome) => [outcome, 0])) as Record<AiEnvoyRevealOutcome, number>;
  return {
    increment: (outcome: AiEnvoyRevealOutcome): void => { totals[outcome] += 1; },
    snapshot: (): Readonly<Record<AiEnvoyRevealOutcome, number>> => ({ ...totals })
  };
};
export type AiEnvoyRevealCounters = ReturnType<typeof createAiEnvoyRevealCounters>;
/** The process's counters, read by the Prometheus output (metrics-prometheus.ts). */
export const aiEnvoyRevealCounters = createAiEnvoyRevealCounters();

/** Lines for /metrics; monotonic, so surviving a runtime rebuild (season rollover) is harmless. */
export const renderAiEnvoyRevealPrometheusLines = (counters: AiEnvoyRevealCounters = aiEnvoyRevealCounters): string[] => {
  const totals = counters.snapshot();
  return ["# TYPE sim_ai_envoy_reveal_total counter", ...AI_ENVOY_REVEAL_OUTCOMES.map((outcome) => `sim_ai_envoy_reveal_total{outcome="${outcome}"} ${totals[outcome]}`)];
};

export type AiEnvoyRevealContext = {
  now: () => number;
  players: ReadonlyMap<string, { isAi: boolean }>;
  tiles: ReadonlyMap<string, DomainTileState>;
  isTileVisibleToPlayer: (playerId: string, x: number, y: number) => boolean;
  visibilityCoverage: Pick<VisibilityCoverageTracker, "addTemporaryRevealCells">;
  visionTransitionCallbacks: VisibilityTransitionCallbacks;
  pendingReveals: PendingTemporaryReveal[];
  emitEvent: (event: SimulationEvent) => void;
  counters?: AiEnvoyRevealCounters;
};

const parsePayload = (payloadJson: string): { targetPlayerId: string; x: number; y: number } | undefined => {
  try {
    const parsed = JSON.parse(payloadJson) as { targetPlayerId?: unknown; x?: unknown; y?: unknown };
    const { targetPlayerId, x, y } = parsed;
    if (typeof targetPlayerId !== "string" || !Number.isInteger(x) || !Number.isInteger(y)) return undefined;
    return { targetPlayerId, x: x as number, y: y as number };
  } catch {
    return undefined;
  }
};

/** The pending-reveal key for one envoy: at most one live look per player and House. */
export const aiEnvoyRevealKey = (targetPlayerId: string): string => `envoy:${targetPlayerId}`;

export const handleAiEnvoyRevealCommand = (context: AiEnvoyRevealContext, command: CommandEnvelope): AiEnvoyRevealOutcome => {
  const outcome = applyAiEnvoyReveal(context, command);
  (context.counters ?? aiEnvoyRevealCounters).increment(outcome);
  return outcome;
};

const applyAiEnvoyReveal = (context: AiEnvoyRevealContext, command: CommandEnvelope): AiEnvoyRevealOutcome => {
  const payload = parsePayload(command.payloadJson);
  if (!payload) return "invalid";
  const viewerId = command.playerId;
  const viewer = context.players.get(viewerId);
  if (!viewer || isAiControlledActor(viewerId, viewer.isAi)) return "not_human";
  if (payload.targetPlayerId === viewerId || payload.targetPlayerId.startsWith("barbarian-") || !context.players.has(payload.targetPlayerId)) return "not_house";
  if (context.tiles.get(simulationTileKey(payload.x, payload.y))?.ownerId !== payload.targetPlayerId) return "not_owned";
  if (!context.isTileVisibleToPlayer(viewerId, payload.x, payload.y)) return "not_visible";
  const key = aiEnvoyRevealKey(payload.targetPlayerId);
  if (context.pendingReveals.some((entry) => entry.kind === "envoy-contact" && entry.playerId === viewerId && entry.tileKey === key)) return "duplicate";
  const cellKeys = context.visibilityCoverage.addTemporaryRevealCells(viewerId, payload.x, payload.y, AI_ENVOY_REVEAL_RADIUS, context.visionTransitionCallbacks);
  context.pendingReveals.push({ kind: "envoy-contact", tileKey: key, playerId: viewerId, expiresAt: context.now() + AI_ENVOY_REVEAL_TTL_MS, cellKeys });
  // The fanout sends the newly visible tiles on a TILE_DELTA_BATCH: an empty one flushes them now.
  context.emitEvent({ eventType: "TILE_DELTA_BATCH", commandId: command.commandId, playerId: viewerId, tileDeltas: [] });
  return "granted";
};
