import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { AI_ENVOY_REVEAL_TTL_MS } from "@border-empires/shared";

import { SimulationRuntime } from "../runtime/runtime.js";
import { createAiEnvoyRevealCounters, handleAiEnvoyRevealCommand, renderAiEnvoyRevealPrometheusLines, type AiEnvoyRevealContext } from "./ai-envoy-reveal.js";

const player = (id: string, isAi: boolean) => ({
  id,
  isAi,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

// Row 20: player-1 holds x 10..14, ai-1 holds x 15..40, so the AI's border starts just inside the player's sight.
const tiles = (): DomainTileState[] => {
  const all: DomainTileState[] = [];
  for (let y = 0; y <= 40; y += 1) {
    for (let x = 0; x <= 60; x += 1) {
      const mine = y === 20 && x >= 10 && x <= 14;
      const theirs = y === 20 && x >= 15 && x <= 40;
      all.push({ x, y, terrain: "LAND", ...(mine ? { ownerId: "player-1", ownershipState: "SETTLED" as const } : {}), ...(theirs ? { ownerId: "ai-1", ownershipState: "SETTLED" as const } : {}) });
    }
  }
  return all;
};

const envoyReveal = (x: number, y: number, now: number, playerId = "player-1", targetPlayerId = "ai-1"): CommandEnvelope => ({
  commandId: `system-runtime:ai-envoy:${playerId}:${targetPlayerId}:${now}`,
  sessionId: "system-runtime:ai-envoy",
  playerId,
  clientSeq: 0,
  issuedAt: now,
  type: "AI_ENVOY_REVEAL",
  payloadJson: JSON.stringify({ targetPlayerId, x, y })
});

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("AI_ENVOY_REVEAL", () => {
  it("gives a one-time look at the AI House's border around a tile the player already sees, then fogs it again", async () => {
    let now = 1_000;
    const seen: SimulationEvent[] = [];
    const runtime = new SimulationRuntime({
      now: () => now,
      initialPlayers: new Map([["player-1", player("player-1", false)], ["ai-1", player("ai-1", true)]]),
      seedTiles: new Map(),
      initialState: { tiles: tiles(), activeLocks: [] }
    });
    runtime.onEvent((event) => seen.push(event));
    const visible = (): Set<number> => new Set(runtime.exportVisibleStateForPlayer("player-1").tiles.filter((t) => t.y === 20 && t.ownerId === "ai-1").map((t) => t.x));
    const before = visible();
    const anchor = Math.max(...before);
    expect(before.has(anchor + 3)).toBe(false);

    // A tile the player can't see is refused: an envoy never reveals past contact.
    runtime.submitCommand(envoyReveal(anchor + 8, 20, now));
    await flush();
    expect(visible()).toEqual(before);

    runtime.submitCommand(envoyReveal(anchor, 20, now));
    await flush();
    expect(visible().has(anchor + 3)).toBe(true);
    expect(seen.some((event) => event.eventType === "TILE_DELTA_BATCH" && event.commandId.startsWith("system-runtime:ai-envoy:"))).toBe(true);

    now += AI_ENVOY_REVEAL_TTL_MS;
    runtime.tickWatchtowerReveals(now);
    expect(visible()).toEqual(before);
    expect(seen.some((event) => event.eventType === "TILE_DELTA_BATCH" && event.commandId.startsWith("envoy-contact-expire:envoy:ai-1:"))).toBe(true);
    // A view command: never written to the command log.
    expect(runtime.snapshot().commands.some((command) => command.type === "AI_ENVOY_REVEAL")).toBe(false);
  });
});

describe("handleAiEnvoyRevealCommand guards", () => {
  const context = (overrides: Partial<AiEnvoyRevealContext> = {}): AiEnvoyRevealContext => ({
    now: () => 0,
    players: new Map([["p", { isAi: false }], ["ai-1", { isAi: true }], ["h2", { isAi: false }], ["barbarian-1", { isAi: false }]]),
    tiles: new Map([["5,5", { x: 5, y: 5, terrain: "LAND", ownerId: "ai-1" } as DomainTileState], ["6,5", { x: 6, y: 5, terrain: "LAND", ownerId: "h2" } as DomainTileState]]),
    isTileVisibleToPlayer: () => true,
    visibilityCoverage: { addTemporaryRevealCells: () => ["5,5"] },
    visionTransitionCallbacks: {} as AiEnvoyRevealContext["visionTransitionCallbacks"],
    pendingReveals: [],
    emitEvent: () => undefined,
    counters: createAiEnvoyRevealCounters(),
    ...overrides
  });
  const command = (playerId: string, targetPlayerId: string, x = 5, y = 5, payloadJson?: string): CommandEnvelope =>
    ({ ...envoyReveal(x, y, 0, playerId, targetPlayerId), ...(payloadJson ? { payloadJson } : {}) });

  it("refuses everything but a human seeing its own contact with another House, and counts each refusal", () => {
    const ctx = context();
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "ai-1", 5, 5, "nope"))).toBe("invalid");
    expect(handleAiEnvoyRevealCommand(ctx, command("ai-1", "ai-1"))).toBe("not_human");
    expect(handleAiEnvoyRevealCommand(ctx, command("barbarian-1", "ai-1"))).toBe("not_human");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "barbarian-1"))).toBe("not_house");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "p"))).toBe("not_house");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "nobody"))).toBe("not_house");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "ai-1", 6, 5))).toBe("not_owned");
    expect(handleAiEnvoyRevealCommand(context({ counters: ctx.counters, isTileVisibleToPlayer: () => false }), command("p", "ai-1"))).toBe("not_visible");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "ai-1"))).toBe("granted");
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "ai-1"))).toBe("duplicate");
    // A human House's card gets the same look (h2 owns 6,5).
    expect(handleAiEnvoyRevealCommand(ctx, command("p", "h2", 6, 5))).toBe("granted");
    expect(ctx.pendingReveals).toHaveLength(2);
    const lines = renderAiEnvoyRevealPrometheusLines(ctx.counters!);
    expect(lines).toContain('sim_ai_envoy_reveal_total{outcome="granted"} 2');
    expect(lines).toContain('sim_ai_envoy_reveal_total{outcome="not_human"} 2');
  });
});
