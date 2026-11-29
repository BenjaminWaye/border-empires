import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import type { CommandEnvelope } from "@border-empires/sim-protocol";

import type { DiplomacyStancePayload } from "../ai-diplomacy-stance/diplomacy-stance-query.js";
import { InMemoryGatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";
import { aiEnvoyPayload, createAiEnvoyCounters, createAiEnvoyService, type AiEnvoyServiceDeps } from "./ai-envoy-service.js";

const socket = {} as WebSocket;

const aiStance = (overrides: Record<string, unknown> = {}): DiplomacyStancePayload => ({
  type: "DIPLOMACY_STANCE",
  targetPlayerName: "House Galewright",
  found: true,
  targetPlayerId: "ai-3",
  ai: true,
  attitude: { level: "CAUTIOUS", score: 0, modifiers: [] },
  pricing: { required: { truce12: 14, truce24: 21, alliance: 40 }, aiHoldings: { gold: 100 } },
  ...overrides
} as DiplomacyStancePayload);

const setup = (overrides: Partial<AiEnvoyServiceDeps> = {}) => {
  const sent: Array<Record<string, unknown>> = [];
  const commands: CommandEnvelope[] = [];
  const profiles = new InMemoryGatewayPlayerProfileStore();
  const counters = createAiEnvoyCounters();
  let season: string | undefined = "season-1";
  const service = createAiEnvoyService({
    isAutoRespondingAi: (id) => id.startsWith("ai-"),
    playerName: (id) => (id === "ai-3" ? "House Galewright" : id),
    currentSeasonId: async () => season,
    profiles,
    answerStance: async () => aiStance(),
    submitSimulationCommand: async (command) => { commands.push(command); },
    isSimulationConnected: () => true,
    sendJson: (_socket, payload) => sent.push(payload as Record<string, unknown>),
    recordGatewayEvent: () => undefined,
    now: () => 1_000,
    counters,
    ...overrides
  });
  const request = (targetPlayerId: string, playerId = "human-1") =>
    service.handle({ type: "AI_ENVOY_REQUEST", targetPlayerId, x: 12, y: 34 }, playerId, socket);
  return { service, sent, commands, profiles, counters, request, setSeason: (id: string | undefined) => { season = id; } };
};

describe("AI envoy service", () => {
  it("sends one envoy per AI House per player per Sector Contest, and records it on the profile", async () => {
    const { sent, commands, profiles, counters, request, setSeason } = setup();
    await request("ai-3");
    expect(sent[0]).toMatchObject({
      type: "AI_ENVOY",
      targetPlayerId: "ai-3",
      houseName: "House Galewright",
      voice: "DEMAND", // ai-3 is Warlike (ai-diplomacy-temperament.ts rotation)
      temperament: "Warlike",
      attitude: "Cautious",
      anchor: { x: 12, y: 34 },
      prices: { truce12: 14, alliance: 40 }
    });
    expect((await profiles.get("human-1"))?.aiEnvoyShownIds).toEqual(["ai-3"]);
    // The look at the border goes to the simulation, which checks the player can see (12, 34).
    expect(commands).toHaveLength(1);
    expect(commands[0]).toMatchObject({ type: "AI_ENVOY_REVEAL", playerId: "human-1", sessionId: "system-runtime:ai-envoy", clientSeq: 0 });
    expect(JSON.parse(commands[0]!.payloadJson)).toEqual({ targetPlayerId: "ai-3", x: 12, y: 34 });

    await request("ai-3");
    expect(sent[1]).toEqual({ type: "AI_ENVOY_NONE", targetPlayerId: "ai-3" });
    expect(commands).toHaveLength(1);

    setSeason("season-2");
    await request("ai-3");
    expect(sent[2]).toMatchObject({ type: "AI_ENVOY", targetPlayerId: "ai-3" });
    expect(counters.snapshot()).toMatchObject({ shown: 2, already_shown: 1 });
  });

  it("answers NONE for a human House, yourself, and an ended contest, without touching the profile", async () => {
    const { sent, profiles, counters, request, setSeason } = setup();
    await request("human-2");
    await request("human-1");
    setSeason(undefined);
    await request("ai-3");
    expect(sent.map((payload) => payload.type)).toEqual(["AI_ENVOY_NONE", "AI_ENVOY_NONE", "AI_ENVOY_NONE"]);
    expect(await profiles.get("human-1")).toBeUndefined();
    expect(counters.snapshot()).toMatchObject({ not_ai: 2, no_season: 1, shown: 0 });
  });

  it("does not record an envoy that could not be built", async () => {
    const { sent, profiles, counters, request } = setup({ answerStance: async () => { throw new Error("sim down"); } });
    await request("ai-3");
    expect(sent).toEqual([{ type: "AI_ENVOY_NONE", targetPlayerId: "ai-3" }]);
    expect((await profiles.get("human-1"))?.aiEnvoyShownIds).toBeUndefined();
    expect(counters.snapshot().failed).toBe(1);
  });

  it("answers a second request for the same House while the first is in flight with NONE", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const { sent, request, counters } = setup({ answerStance: async () => { await gate; return aiStance(); } });
    const first = request("ai-3");
    await request("ai-3");
    release();
    await first;
    expect(sent.map((payload) => payload.type)).toEqual(["AI_ENVOY_NONE", "AI_ENVOY"]);
    expect(counters.snapshot()).toMatchObject({ in_flight: 1, shown: 1 });
  });

  it("counts answers only for an envoy actually sent", async () => {
    const { service, request, counters } = setup();
    await service.handle({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "ACCEPTED" }, "human-1", socket);
    await request("ai-3");
    await service.handle({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "REFUSED" }, "human-1", socket);
    await service.handle({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "LATER" }, "human-1", socket);
    expect(counters.snapshot()).toMatchObject({ answer_unknown: 1, accepted: 0, refused: 1, later: 1 });
    expect(counters.renderPrometheus()).toContain('gateway_ai_envoy_total{outcome="shown"} 1');
  });

  it("leaves other messages alone", async () => {
    const { service } = setup();
    expect(await service.handle({ type: "DIPLOMACY_STANCE_REQUEST", targetPlayerName: "x" }, "human-1", socket)).toBe(false);
  });
});

describe("aiEnvoyPayload", () => {
  it("speaks by temperament and carries the AI's refusals", () => {
    const anchor = { x: 1, y: 2 };
    expect(aiEnvoyPayload({ targetPlayerId: "ai-2", houseName: "House Cinderfell", anchor, stance: aiStance() }).voice).toBe("TRADE"); // Merchant
    expect(aiEnvoyPayload({ targetPlayerId: "ai-1", houseName: "House Brassmoor", anchor, stance: aiStance() }).voice).toBe("TRUCE"); // Measured
    expect(aiEnvoyPayload({ targetPlayerId: "ai-4", houseName: "House Emberwick", anchor, stance: aiStance() }).voice).toBe("TRUCE"); // Conciliatory
    expect(aiEnvoyPayload({ targetPlayerId: "ai-5", houseName: "House Galewright", anchor, stance: aiStance() }).voice).toBe("DEMAND"); // Vengeful
    const refused = aiEnvoyPayload({ targetPlayerId: "ai-3", houseName: "House Coppergate", anchor, stance: aiStance({ allianceRefusal: "No." }) });
    expect(refused.allianceRefusal).toBe("No.");
    expect(refused.noble).toEqual({ name: "Milo Coppergate", title: "Head of House Coppergate" });
  });

  it("offers no prices when the AI couldn't be read", () => {
    const payload = aiEnvoyPayload({ targetPlayerId: "ai-1", houseName: "House Brassmoor", anchor: { x: 0, y: 0 }, stance: aiStance({ pricing: undefined, attitude: undefined }) });
    expect(payload.prices).toBeUndefined();
    expect(payload.attitude).toBeUndefined();
  });
});
