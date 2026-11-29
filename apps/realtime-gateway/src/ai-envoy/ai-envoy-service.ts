// The AI envoy on first contact (shared ai-envoy.ts; first-15 round 4, owner
// 2026-11-29). AI_ENVOY_REQUEST: the client saw land of a House it hasn't
// asked about this session. For an AI House whose envoy this player hasn't
// had this Sector Contest, the gateway records it on the player's profile,
// asks the simulation for the envoy's look at that border (AI_ENVOY_REVEAL;
// the simulation checks the player can see the tile) and answers AI_ENVOY
// with the House's temperament and its prices from the deal screen's own
// stance query. Every other request is answered AI_ENVOY_NONE, so the client
// can move on to its next sighting. The card's buttons use the existing
// truce/alliance requests, which the AI prices again itself; AI_ENVOY_ANSWER
// only says which button was pressed, for the counters.
import crypto from "node:crypto";
import { aiEnvoyAlreadyShown, aiEnvoyNoble, type AiEnvoyPayload, type AiEnvoyVoice, type ClientMessage } from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { WebSocket } from "ws";

import type { DiplomacyStancePayload } from "../ai-diplomacy-stance/diplomacy-stance-query.js";
import { aiTemperamentForId, type AiTemperamentKind } from "../ai-diplomacy-stance/ai-diplomacy-temperament.js";
import type { GatewayPlayerProfileStore } from "../player-profile-store/player-profile-store.js";

export const AI_ENVOY_OUTCOMES = [
  "shown", "accepted", "refused", "later", "not_ai", "already_shown", "in_flight", "no_season", "failed", "evicted", "reveal_failed", "answer_unknown"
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
  playerName: (playerId: string) => string;
  /** The running Sector Contest, or undefined when it can't be read or has ended (no envoys then). */
  currentSeasonId: () => Promise<string | undefined>;
  profiles: Pick<GatewayPlayerProfileStore, "get" | "recordAiEnvoyShown">;
  answerStance: (requesterId: string, targetName: string, targetId: string) => Promise<DiplomacyStancePayload>;
  /** Already wrapped in the gateway's submit timeout. */
  submitSimulationCommand: (command: CommandEnvelope) => Promise<unknown>;
  isSimulationConnected: () => boolean;
  sendJson: (socket: WebSocket, payload: unknown) => void;
  recordGatewayEvent: (level: "info" | "warn" | "error", event: string, payload?: Record<string, unknown>) => void;
  now: () => number;
  counters?: AiEnvoyCounters;
};

/** The card's contents from the stance reply; prices only when the AI could be read. */
export const aiEnvoyPayload = (input: {
  targetPlayerId: string;
  houseName: string;
  anchor: { x: number; y: number };
  stance: DiplomacyStancePayload;
}): AiEnvoyPayload => {
  const temperament = aiTemperamentForId(input.targetPlayerId);
  const ai = input.stance.found && input.stance.ai ? input.stance : undefined;
  const pricing = ai?.pricing;
  return {
    type: "AI_ENVOY",
    targetPlayerId: input.targetPlayerId,
    houseName: input.houseName,
    noble: aiEnvoyNoble(input.targetPlayerId, input.houseName),
    voice: AI_ENVOY_VOICE_BY_TEMPERAMENT[temperament.kind],
    temperament: temperament.label,
    ...(ai?.attitude ? { attitude: titleCase(ai.attitude.level) } : {}),
    anchor: input.anchor,
    ...(pricing ? { prices: { truce12: pricing.required.truce12, alliance: pricing.required.alliance } } : {}),
    ...(ai?.truceRefusal ? { truceRefusal: ai.truceRefusal } : {}),
    ...(ai?.allianceRefusal ? { allianceRefusal: ai.allianceRefusal } : {})
  };
};

export type AiEnvoyService = {
  /** Handles AI_ENVOY_REQUEST / AI_ENVOY_ANSWER; false for any other message. */
  handle: (message: ClientMessage, playerId: string, socket: WebSocket) => Promise<boolean>;
};

export const createAiEnvoyService = (deps: AiEnvoyServiceDeps): AiEnvoyService => {
  const counters = deps.counters ?? aiEnvoyCounters;
  // Pairs being answered right now: a second request for the same House waits for nothing and gets NONE.
  // Bounded by live requests (each removes itself), never by players or seasons.
  const inFlight = new Set<string>();

  const none = (socket: WebSocket, targetPlayerId: string, outcome: AiEnvoyOutcome): void => {
    counters.increment(outcome);
    deps.sendJson(socket, { type: "AI_ENVOY_NONE", targetPlayerId });
  };

  const requestReveal = (playerId: string, targetPlayerId: string, x: number, y: number): void => {
    if (!deps.isSimulationConnected()) {
      counters.increment("reveal_failed");
      return;
    }
    const now = deps.now();
    const command: CommandEnvelope = {
      commandId: `system-runtime:ai-envoy:${playerId}:${targetPlayerId}:${crypto.randomUUID()}`,
      sessionId: "system-runtime:ai-envoy",
      playerId,
      clientSeq: 0,
      issuedAt: now,
      type: "AI_ENVOY_REVEAL",
      payloadJson: JSON.stringify({ targetPlayerId, x, y })
    };
    void deps.submitSimulationCommand(command).catch((error: unknown) => {
      counters.increment("reveal_failed");
      deps.recordGatewayEvent("warn", "gateway_ai_envoy_reveal_failed", { playerId, targetPlayerId, error: String(error) });
    });
  };

  const request = async (playerId: string, targetPlayerId: string, anchor: { x: number; y: number }, socket: WebSocket): Promise<void> => {
    if (targetPlayerId === playerId || !deps.isAutoRespondingAi(targetPlayerId)) return none(socket, targetPlayerId, "not_ai");
    const pair = `${playerId}:${targetPlayerId}`;
    if (inFlight.has(pair)) return none(socket, targetPlayerId, "in_flight");
    inFlight.add(pair);
    try {
      const seasonId = await deps.currentSeasonId();
      if (!seasonId) return none(socket, targetPlayerId, "no_season");
      if (aiEnvoyAlreadyShown(await deps.profiles.get(playerId), seasonId, targetPlayerId)) return none(socket, targetPlayerId, "already_shown");
      const houseName = deps.playerName(targetPlayerId);
      const stance = await deps.answerStance(playerId, houseName, targetPlayerId);
      // Recorded before it is sent: a lost reply costs one envoy, a repeat would cost a second card.
      const { evicted } = await deps.profiles.recordAiEnvoyShown(playerId, targetPlayerId, seasonId);
      if (evicted > 0) counters.increment("evicted", evicted);
      requestReveal(playerId, targetPlayerId, anchor.x, anchor.y);
      deps.sendJson(socket, aiEnvoyPayload({ targetPlayerId, houseName, anchor, stance }));
      counters.increment("shown");
    } catch (error) {
      deps.recordGatewayEvent("warn", "gateway_ai_envoy_failed", { playerId, targetPlayerId, error: String(error) });
      none(socket, targetPlayerId, "failed");
    } finally {
      inFlight.delete(pair);
    }
  };

  const ANSWER_OUTCOME = { ACCEPTED: "accepted", REFUSED: "refused", LATER: "later" } as const;
  const answer = async (playerId: string, targetPlayerId: string, choice: keyof typeof ANSWER_OUTCOME): Promise<void> => {
    // Counted only for an envoy this player was actually sent this Sector Contest.
    const seasonId = await deps.currentSeasonId().catch(() => undefined);
    const profile = await deps.profiles.get(playerId).catch(() => undefined);
    counters.increment(seasonId && aiEnvoyAlreadyShown(profile, seasonId, targetPlayerId) ? ANSWER_OUTCOME[choice] : "answer_unknown");
  };

  return {
    handle: async (message, playerId, socket) => {
      if (message.type === "AI_ENVOY_REQUEST") {
        await request(playerId, message.targetPlayerId, { x: message.x, y: message.y }, socket);
        return true;
      }
      if (message.type === "AI_ENVOY_ANSWER") {
        await answer(playerId, message.targetPlayerId, message.answer);
        return true;
      }
      return false;
    }
  };
};
