import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";
import type { CommandEnvelope } from "@border-empires/sim-protocol";

import type { DiplomacyStancePayload } from "../ai-diplomacy-stance/diplomacy-stance-query.js";
import { InMemoryGatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";
import { createAiEnvoyQuotes } from "./ai-envoy-quotes.js";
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
  const refusals: string[] = [];
  const names: Record<string, string> = { "ai-3": "House Galewright", "ai-1": "House Brassmoor", "ai-2": "House Cinderfell", "human-1": "Me", "human-2": "Nauticus" };
  const service = createAiEnvoyService({
    isAutoRespondingAi: (id) => id.startsWith("ai-"),
    resolvePlayer: (id) => (names[id] ? { id, name: names[id]! } : undefined),
    titleOf: async (id) => (id === "human-2" ? "Count" : undefined),
    recordDemandRefused: (aiId, playerId) => {
      const key = `${aiId}:${playerId}`;
      if (refusals.includes(key)) return false;
      refusals.push(key);
      return true;
    },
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
  const answer = (targetPlayerId: string, choice: "ACCEPTED" | "REFUSED" | "LATER") =>
    service.handle({ type: "AI_ENVOY_ANSWER", targetPlayerId, answer: choice }, "human-1", socket);
  const seed = (targetPlayerIds: string[]) => service.handle({ type: "AI_ENVOY_SEED", targetPlayerIds }, "human-1", socket);
  return { service, sent, commands, profiles, counters, refusals, request, answer, seed, setSeason: (id: string | undefined) => { season = id; } };
};

describe("AI envoy service", () => {
  it("answers for a House that saw the player first with no place and no look at its border", async () => {
    const { service, sent, commands, counters } = setup();
    for (const targetPlayerId of ["ai-3", "human-2"]) await service.handle({ type: "AI_ENVOY_REQUEST", targetPlayerId }, "human-1", socket);
    expect(sent.map((card) => card.kind)).toEqual(["AI", "HOUSE"]);
    for (const card of sent) expect(card).not.toHaveProperty("anchor");
    expect(commands).toEqual([]);
    expect(counters.snapshot()).toMatchObject({ saw_you_first: 2, shown: 1, shown_house: 1 });
  });

  it("keeps the price only of a card that offers a truce, until the player refuses it", async () => {
    const held = (quotes: ReturnType<typeof createAiEnvoyQuotes>) => quotes.honours({ playerId: "human-1", aiPlayerId: "ai-3", terms: { give: { gold: 14 }, ask: { gold: 0 } }, now: 2_000 });
    const quotes = createAiEnvoyQuotes();
    const truce = async () => aiStance({ allianceRefusal: "No." });
    await setup({ quotes, answerStance: truce }).request("ai-3");
    expect(held(quotes)).toBe(true);
    // ai-3 demands fealty: its card never shows the truce price, so nothing is promised (review of #3432).
    await setup({ quotes }).request("ai-3");
    await setup({ quotes, answerStance: async () => aiStance({ allianceRefusal: "No.", truceRefusal: "No." }) }).request("ai-3");
    expect(quotes.size()).toBe(0);
    const refused = setup({ quotes, answerStance: truce });
    await refused.request("ai-3");
    await refused.answer("ai-3", "REFUSED");
    expect(held(quotes)).toBe(false);
  });

  it("sends one envoy per AI House per player per Sector Contest, and records it on the profile", async () => {
    const { sent, commands, profiles, counters, request, setSeason } = setup();
    await request("ai-3");
    expect(sent[0]).toMatchObject({
      type: "AI_ENVOY",
      kind: "AI",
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

  it("sends a human House the same kind of card, with its title and no speech, and records it too", async () => {
    const { sent, commands, profiles, counters, request } = setup();
    await request("human-2");
    expect(sent[0]).toEqual({ type: "AI_ENVOY", kind: "HOUSE", targetPlayerId: "human-2", houseName: "Nauticus", title: "Count, Head of House Nauticus", anchor: { x: 12, y: 34 } });
    expect(commands.map((command) => command.type)).toEqual(["AI_ENVOY_REVEAL"]);
    await request("human-2");
    expect(sent[1]).toEqual({ type: "AI_ENVOY_NONE", targetPlayerId: "human-2" });
    expect((await profiles.get("human-1"))?.aiEnvoyShownIds).toEqual(["human-2"]);
    expect(counters.snapshot()).toMatchObject({ shown_house: 1, already_shown: 1 });
  });

  it("answers NONE for yourself, the Insurgents, an unknown id and an ended contest, without touching the profile", async () => {
    const { sent, profiles, counters, request, setSeason } = setup();
    await request("human-1");
    await request("barbarian-1");
    await request("ghost");
    setSeason(undefined);
    await request("ai-3");
    expect(sent.map((payload) => payload.type)).toEqual(["AI_ENVOY_NONE", "AI_ENVOY_NONE", "AI_ENVOY_NONE", "AI_ENVOY_NONE"]);
    expect(await profiles.get("human-1")).toBeUndefined();
    expect(counters.snapshot()).toMatchObject({ not_house: 3, no_season: 1, shown: 0 });
  });

  it("no backfill: the first load's Houses are recorded as met without a card, and only for a player with no record", async () => {
    const { sent, profiles, counters, request, seed } = setup();
    await seed(["ai-3", "human-2", "human-1", "barbarian-1"]);
    expect(sent).toEqual([{ type: "AI_ENVOY_SEED_DONE" }]);
    expect((await profiles.get("human-1"))?.aiEnvoyShownIds).toEqual(["ai-3", "human-2"]);
    await request("ai-3");
    await request("human-2");
    expect(sent.slice(1).map((payload) => payload.type)).toEqual(["AI_ENVOY_NONE", "AI_ENVOY_NONE"]);
    // A House met later still sends its card; a later load's seed changes nothing.
    await request("ai-1");
    expect(sent[3]).toMatchObject({ type: "AI_ENVOY", targetPlayerId: "ai-1" });
    await seed(["ai-2"]);
    expect((await profiles.get("human-1"))?.aiEnvoyShownIds).toEqual(["ai-3", "human-2", "ai-1"]);
    expect(counters.snapshot()).toMatchObject({ seeded: 2, seed_skipped: 1, shown: 1 });
  });

  it("an empty first-load seed still starts the record, so later loads aren't seeded", async () => {
    const { profiles, seed } = setup();
    await seed([]);
    expect(await profiles.get("human-1")).toMatchObject({ aiEnvoyShownIds: [], aiEnvoyShownSeasonId: "season-1" });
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

  it("counts answers only for a card actually sent", async () => {
    const { request, answer, counters } = setup();
    await answer("ai-3", "ACCEPTED");
    await request("ai-3");
    await answer("ai-3", "LATER");
    expect(counters.snapshot()).toMatchObject({ answer_unknown: 1, accepted: 0, later: 1 });
    expect(counters.renderPrometheus()).toContain('gateway_ai_envoy_total{outcome="shown"} 1');
  });

  it("refusing a Warlike or Vengeful demand lowers that AI's attitude once; refusing a truce or trade offer is free", async () => {
    const { service, request, answer, counters, refusals } = setup();
    for (const id of ["ai-3", "ai-1", "ai-2", "human-2"]) await request(id); // Warlike, Measured, Merchant, human
    await answer("ai-1", "REFUSED");
    await answer("ai-2", "REFUSED");
    await answer("human-2", "REFUSED");
    // Warlike too, but its card only offered a truce.
    await service.handle({ type: "AI_ENVOY_ANSWER", targetPlayerId: "ai-3", answer: "REFUSED", demanded: false }, "human-1", socket);
    expect(refusals).toEqual([]);
    await answer("ai-3", "REFUSED");
    await answer("ai-3", "REFUSED");
    expect(refusals).toEqual(["ai-3:human-1"]);
    expect(counters.snapshot()).toMatchObject({ refused: 6, demand_refusal_penalty: 1 });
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
    // Fast playtest run 7, pt-grandparent: "Open trade" from a House that can't take another supply agreement.
    expect(aiEnvoyPayload({ targetPlayerId: "ai-2", houseName: "House Cinderfell", anchor, stance: aiStance({ supplyAgreementsFull: true }) }).voice).toBe("TRUCE");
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
