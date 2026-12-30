// First contact (shared ai-envoy.ts; first-15 round 4, owner 2026-11-29).
// AI_ENVOY_REQUEST: the client saw land of a House it hasn't asked about this
// session. For any House whose card this player hasn't had this Sector
// Contest, the gateway records it on the player's profile, asks the
// simulation for a look at that border (AI_ENVOY_REVEAL; the simulation
// checks the player can see the tile) and answers AI_ENVOY: an AI House's
// envoy (temperament and prices from the deal screen's own stance query), or
// a human House's card (crest, name, title, "Write to them"). Everything else
// is answered AI_ENVOY_NONE, so the client can move on to its next sighting.
// A request without a tile (the House saw the player first) gets the same card with
// no place in it and no look at the border.
// AI_ENVOY_SEED (no backfill): a player with no record yet has the Houses
// already in sight recorded as met, with no card. AI_ENVOY_ANSWER says which
// button was pressed, for the counters; refusing a Warlike or Vengeful AI's
// demand also lowers that AI's attitude to the player by one step.
import crypto from "node:crypto";
import { aiEnvoyQuotes, type AiEnvoyQuotes } from "./ai-envoy-quotes.js";
import { aiEnvoyAlreadyShown, aiEnvoyNoble, houseHeadTitle, type AiEnvoyAiPayload, type AiEnvoyHousePayload, type AiEnvoyVoice, type ClientMessage } from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { WebSocket } from "ws";

import type { DiplomacyStancePayload } from "../ai-diplomacy-stance/diplomacy-stance-query.js";
import { aiTemperamentForId, type AiTemperamentKind } from "../ai-diplomacy-stance/ai-diplomacy-temperament.js";
import type { GatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";

export const AI_ENVOY_OUTCOMES = [
  "shown", "shown_house", "accepted", "refused", "later", "demand_refusal_penalty", "not_house", "already_shown", "in_flight", "no_season",
  "failed", "evicted", "reveal_failed", "answer_unknown", "seeded", "seed_skipped", "saw_you_first"
] as const;
export type AiEnvoyOutcome = (typeof AI_ENVOY_OUTCOMES)[number];

export const createAiEnvoyCounters = () => {
  const totals = Object.fromEntries(AI_ENVOY_OUTCOMES.map((outcome) => [outcome, 0])) as Record<AiEnvoyOutcome, number>;
  return {
    increment: (outcome: AiEnvoyOutcome, amount = 1): void => { totals[outcome] += amount; },
    snapshot: (): Readonly<Record<AiEnvoyOutcome, number>> => ({ ...totals }),
    /** Starts and ends with a newline, like the other sources /metrics appends. */
    renderPrometheus: (): string =>
      "\n" + ["# TYPE gateway_ai_envoy_total counter", ...AI_ENVOY_OUTCOMES.map((outcome) => `gateway_ai_envoy_total{outcome="${outcome}"} ${totals[outcome]}`)].join("\n") + "\n"
  };
};
export type AiEnvoyCounters = ReturnType<typeof createAiEnvoyCounters>;
/** The process's counters, appended to /metrics (http-routes.ts). */
export const aiEnvoyCounters = createAiEnvoyCounters();

/** How each temperament's envoy speaks: Warlike and Vengeful Houses demand, Merchants trade, the rest offer a truce. */
export const AI_ENVOY_VOICE_BY_TEMPERAMENT: Record<AiTemperamentKind, AiEnvoyVoice> = {
  WARLIKE: "DEMAND",
  VENGEFUL: "DEMAND",
  MERCHANT: "TRADE",
  MEASURED: "TRUCE",
  PEACEABLE: "TRUCE"
};

const titleCase = (level: string): string => level.charAt(0) + level.slice(1).toLowerCase();

export type AiEnvoyServiceDeps = {
  isAutoRespondingAi: (playerId: string) => boolean;
  /** A House on the roster (human or AI), or undefined. */
  resolvePlayer: (playerId: string) => { id: string; name: string } | undefined;
  /** A human House's claimed title ("Count"), if any. */
  titleOf?: (playerId: string) => Promise<string | undefined>;
  /** The running Sector Contest, or undefined when it can't be read or has ended (no cards then). */
  currentSeasonId: () => Promise<string | undefined>;
  profiles: Pick<GatewayPlayerProfileStore, "get" | "recordAiEnvoyShown">;
  answerStance: (requesterId: string, targetName: string, targetId: string) => Promise<DiplomacyStancePayload>;
  /** Lowers the AI's attitude to the player a step (AI memory); false when a refusal is already remembered. */
  recordDemandRefused: (aiPlayerId: string, playerId: string) => boolean;
  /** Already wrapped in the gateway's submit timeout. */
  submitSimulationCommand: (command: CommandEnvelope) => Promise<unknown>;
  isSimulationConnected: () => boolean;
  sendJson: (socket: WebSocket, payload: unknown) => void;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  now: () => number;
  counters?: AiEnvoyCounters;
  /** Where the card's truce price is kept for the answer; defaults to the process's own. */
  quotes?: AiEnvoyQuotes;
};

/** An AI House's envoy from the stance reply; prices only when the AI could be read. */
export const aiEnvoyPayload = (input: {
  targetPlayerId: string;
  houseName: string;
  anchor?: { x: number; y: number } | undefined;
  stance: DiplomacyStancePayload;
}): AiEnvoyAiPayload => {
  const temperament = aiTemperamentForId(input.targetPlayerId);
  const ai = input.stance.found && input.stance.ai ? input.stance : undefined;
  const pricing = ai?.pricing;
  const voice = AI_ENVOY_VOICE_BY_TEMPERAMENT[temperament.kind];
  return {
    type: "AI_ENVOY",
    kind: "AI",
    targetPlayerId: input.targetPlayerId,
    houseName: input.houseName,
    noble: aiEnvoyNoble(input.targetPlayerId, input.houseName),
    // A Merchant with no supply agreement to spare offers a truce: "Open trade" led to a deal nobody could send (fast playtest run 7).
    voice: voice === "TRADE" && ai?.supplyAgreementsFull ? "TRUCE" : voice,
    temperament: temperament.label,
    ...(ai?.attitude ? { attitude: titleCase(ai.attitude.level) } : {}),
    ...(input.anchor ? { anchor: input.anchor } : {}),
    ...(pricing ? { prices: { truce12: pricing.required.truce12, alliance: pricing.required.alliance } } : {}),
    ...(ai?.truceRefusal ? { truceRefusal: ai.truceRefusal } : {}),
    ...(ai?.allianceRefusal ? { allianceRefusal: ai.allianceRefusal } : {})
  };
};

/** The 12h truce price the card itself offers, if a truce is what it offers (aiEnvoyProposal, client-ai-envoy-proposal.ts). */
export const envoyTruceQuote = (card: AiEnvoyAiPayload): number | undefined => {
  if (!card.prices || card.truceRefusal || card.voice === "TRADE") return undefined;
  if (card.voice === "DEMAND" && card.prices.alliance !== null && !card.allianceRefusal) return undefined;
  return card.prices.truce12 ?? undefined;
};

/** A human House's card: its title is its claimed title, if any, before "Head of House …". */
export const houseCardPayload = (input: { targetPlayerId: string; houseName: string; anchor?: { x: number; y: number } | undefined; claimedTitle?: string | undefined }): AiEnvoyHousePayload => ({
  type: "AI_ENVOY",
  kind: "HOUSE",
  targetPlayerId: input.targetPlayerId,
  houseName: input.houseName,
  title: input.claimedTitle ? `${input.claimedTitle}, ${houseHeadTitle(input.houseName)}` : houseHeadTitle(input.houseName),
  ...(input.anchor ? { anchor: input.anchor } : {})
});

export type AiEnvoyService = {
  /** Handles AI_ENVOY_REQUEST / AI_ENVOY_SEED / AI_ENVOY_ANSWER; false for any other message. */
  handle: (message: ClientMessage, playerId: string, socket: WebSocket) => Promise<boolean>;
};

export const createAiEnvoyService = (deps: AiEnvoyServiceDeps): AiEnvoyService => {
  const counters = deps.counters ?? aiEnvoyCounters;
  const quotes = deps.quotes ?? aiEnvoyQuotes;
  // Pairs being answered right now: a second request for the same House gets NONE.
  // Bounded by live requests (each removes itself), never by players or seasons.
  const inFlight = new Set<string>();
  const isOtherHouse = (playerId: string, targetPlayerId: string): boolean =>
    targetPlayerId !== playerId && !targetPlayerId.startsWith("barbarian-") && deps.resolvePlayer(targetPlayerId) !== undefined;

  const none = (socket: WebSocket, targetPlayerId: string, outcome: AiEnvoyOutcome): void => {
    counters.increment(outcome);
    deps.sendJson(socket, { type: "AI_ENVOY_NONE", targetPlayerId });
  };

  const requestReveal = (playerId: string, targetPlayerId: string, x: number, y: number): void => {
    if (!deps.isSimulationConnected()) {
      counters.increment("reveal_failed");
      return;
    }
    const command: CommandEnvelope = {
      commandId: `system-runtime:ai-envoy:${playerId}:${targetPlayerId}:${crypto.randomUUID()}`,
      sessionId: "system-runtime:ai-envoy",
      playerId,
      clientSeq: 0,
      issuedAt: deps.now(),
      type: "AI_ENVOY_REVEAL",
      payloadJson: JSON.stringify({ targetPlayerId, x, y })
    };
    void deps.submitSimulationCommand(command).catch((error: unknown) => {
      counters.increment("reveal_failed");
      deps.recordGatewayEvent("warn", "gateway_ai_envoy_reveal_failed", { playerId, targetPlayerId, error: String(error) });
    });
  };

  const request = async (playerId: string, targetPlayerId: string, anchor: { x: number; y: number } | undefined, socket: WebSocket): Promise<void> => {
    if (!isOtherHouse(playerId, targetPlayerId)) return none(socket, targetPlayerId, "not_house");
    const pair = `${playerId}:${targetPlayerId}`;
    if (inFlight.has(pair)) return none(socket, targetPlayerId, "in_flight");
    inFlight.add(pair);
    try {
      const seasonId = await deps.currentSeasonId();
      if (!seasonId) return none(socket, targetPlayerId, "no_season");
      if (aiEnvoyAlreadyShown(await deps.profiles.get(playerId), seasonId, targetPlayerId)) return none(socket, targetPlayerId, "already_shown");
      const houseName = deps.resolvePlayer(targetPlayerId)?.name ?? targetPlayerId;
      const ai = deps.isAutoRespondingAi(targetPlayerId);
      const payload = ai
        ? aiEnvoyPayload({ targetPlayerId, houseName, anchor, stance: await deps.answerStance(playerId, houseName, targetPlayerId) })
        : houseCardPayload({ targetPlayerId, houseName, anchor, claimedTitle: await deps.titleOf?.(targetPlayerId).catch(() => undefined) });
      // Recorded before it is sent: a lost reply costs one card, a repeat would cost a second.
      const { evicted } = await deps.profiles.recordAiEnvoyShown(playerId, targetPlayerId, seasonId);
      if (evicted > 0) counters.increment("evicted", evicted);
      if (anchor) requestReveal(playerId, targetPlayerId, anchor.x, anchor.y);
      else counters.increment("saw_you_first");
      const quote = payload.kind === "AI" ? envoyTruceQuote(payload) : undefined;
      if (quote !== undefined) quotes.keep(playerId, targetPlayerId, quote, deps.now());
      deps.sendJson(socket, payload);
      counters.increment(ai ? "shown" : "shown_house");
    } catch (error) {
      deps.recordGatewayEvent("warn", "gateway_ai_envoy_failed", { playerId, targetPlayerId, error: String(error) });
      none(socket, targetPlayerId, "failed");
    } finally {
      inFlight.delete(pair);
    }
  };

  // No backfill: only a player with no record at all (first load after this shipped) is seeded.
  const seed = async (playerId: string, targetPlayerIds: readonly string[], socket: WebSocket): Promise<void> => {
    try {
      const seasonId = await deps.currentSeasonId();
      const profile = await deps.profiles.get(playerId);
      if (!seasonId || profile?.aiEnvoyShownSeasonId !== undefined) {
        counters.increment("seed_skipped");
        return;
      }
      const houses = targetPlayerIds.filter((id) => isOtherHouse(playerId, id));
      const { evicted } = await deps.profiles.recordAiEnvoyShown(playerId, houses, seasonId);
      if (evicted > 0) counters.increment("evicted", evicted);
      counters.increment("seeded", houses.length);
    } catch (error) {
      deps.recordGatewayEvent("warn", "gateway_ai_envoy_seed_failed", { playerId, error: String(error) });
      counters.increment("failed");
    } finally {
      deps.sendJson(socket, { type: "AI_ENVOY_SEED_DONE" });
    }
  };

  const ANSWER_OUTCOME = { ACCEPTED: "accepted", REFUSED: "refused", LATER: "later" } as const;
  const answer = async (playerId: string, targetPlayerId: string, choice: keyof typeof ANSWER_OUTCOME, demanded = true): Promise<void> => {
    // Counted only for a card this player was actually sent this Sector Contest.
    const seasonId = await deps.currentSeasonId().catch(() => undefined);
    const profile = await deps.profiles.get(playerId).catch(() => undefined);
    if (!seasonId || !aiEnvoyAlreadyShown(profile, seasonId, targetPlayerId)) return counters.increment("answer_unknown");
    counters.increment(ANSWER_OUTCOME[choice]);
    if (choice === "REFUSED") quotes.drop(playerId, targetPlayerId);
    // Refusing a demand costs a step of the AI's attitude; refusing a truce or trade offer is free.
    const demand = demanded && deps.isAutoRespondingAi(targetPlayerId) && AI_ENVOY_VOICE_BY_TEMPERAMENT[aiTemperamentForId(targetPlayerId).kind] === "DEMAND";
    if (choice === "REFUSED" && demand && deps.recordDemandRefused(targetPlayerId, playerId)) counters.increment("demand_refusal_penalty");
  };

  return {
    handle: async (message, playerId, socket) => {
      if (message.type === "AI_ENVOY_REQUEST") {
        await request(playerId, message.targetPlayerId, message.x !== undefined && message.y !== undefined ? { x: message.x, y: message.y } : undefined, socket);
        return true;
      }
      if (message.type === "AI_ENVOY_SEED") {
        await seed(playerId, message.targetPlayerIds, socket);
        return true;
      }
      if (message.type === "AI_ENVOY_ANSWER") {
        await answer(playerId, message.targetPlayerId, message.answer, message.demanded);
        return true;
      }
      return false;
    }
  };
};
