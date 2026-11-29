// The AI envoy (first-15 round 4, owner decision 2026-11-29): the first time a
// human player sees land held by an AI House, that House's noble sends an
// envoy. The client asks for it (AI_ENVOY_REQUEST, with the tile it saw); the
// gateway checks the target is an AI and that this player hasn't had its
// envoy this Sector Contest, records it on the player's profile, asks the
// simulation for a short look at the House's border around that tile
// (AI_ENVOY_REVEAL, validated there against the player's vision), and answers
// with AI_ENVOY: who the House is, its temperament and the price it would take
// for its proposal, from the same pricing as the deal screen. The card's
// buttons send the existing TRUCE_REQUEST / ALLIANCE_REQUEST (or open the deal
// screen), so the AI re-prices every deal itself. AI_ENVOY_ANSWER only reports
// which button was pressed, for the counters.
import { z } from "zod";

import { LEGACY_SEASONAL_AI_NAMES, legacySeasonalAiNameForId } from "../seasonal-ai-names/seasonal-ai-names.js";

/** How an envoy speaks: a demand for fealty, an offer of truce, or an offer of trade. */
export const AI_ENVOY_VOICES = ["DEMAND", "TRUCE", "TRADE"] as const;
export type AiEnvoyVoice = (typeof AI_ENVOY_VOICES)[number];

export const AI_ENVOY_ANSWERS = ["ACCEPTED", "REFUSED", "LATER"] as const;
export type AiEnvoyAnswer = (typeof AI_ENVOY_ANSWERS)[number];

/** The look an envoy grants at the House's border: the watchtower pulse's radius, for the waystation look's time. */
export const AI_ENVOY_REVEAL_RADIUS = 5;
export const AI_ENVOY_REVEAL_TTL_MS = 5 * 60_000;
/** Envoys remembered per player per Sector Contest: above any sector's AI count, so the cap never drops a real one. */
export const AI_ENVOY_MAX_SHOWN = 128;

const coordinate = z.number().int().min(0).max(100_000);
export const AiEnvoyRequestMessageSchema = z.object({
  type: z.literal("AI_ENVOY_REQUEST"),
  targetPlayerId: z.string().min(1).max(64),
  x: coordinate,
  y: coordinate
});
export const AiEnvoyAnswerMessageSchema = z.object({
  type: z.literal("AI_ENVOY_ANSWER"),
  targetPlayerId: z.string().min(1).max(64),
  answer: z.enum(AI_ENVOY_ANSWERS)
});
export const AI_ENVOY_CLIENT_MESSAGE_SCHEMAS = [AiEnvoyRequestMessageSchema, AiEnvoyAnswerMessageSchema] as const;

/** The gateway's AI_ENVOY reply. Prices are whole coin; a negative truce price is what the AI would pay. */
export type AiEnvoyPayload = {
  type: "AI_ENVOY";
  targetPlayerId: string;
  houseName: string;
  noble: { name: string; title: string };
  voice: AiEnvoyVoice;
  /** The House's fixed temperament ("Warlike") and, when it could be read, its attitude to you ("Cautious"). */
  temperament: string;
  attitude?: string;
  /** The tile the player saw, for "Show on map". */
  anchor: { x: number; y: number };
  /** Absent when the AI couldn't be read right now: the card then offers the deal screen. */
  prices?: { truce12: number | null; alliance: number | null };
  truceRefusal?: string;
  allianceRefusal?: string;
};

/** The player's envoys for one Sector Contest, as stored on the profile. */
export type AiEnvoyShownRecord = { aiEnvoyShownIds?: string[]; aiEnvoyShownSeasonId?: string };

/** Whether this AI's envoy was already shown to the player in `seasonId`. */
export const aiEnvoyAlreadyShown = (record: AiEnvoyShownRecord | undefined, seasonId: string, aiPlayerId: string): boolean =>
  record?.aiEnvoyShownSeasonId === seasonId && (record.aiEnvoyShownIds ?? []).includes(aiPlayerId);

/**
 * The record after showing `aiPlayerId`'s envoy: another season starts over, and past
 * AI_ENVOY_MAX_SHOWN the oldest is dropped (`evicted` counts it).
 */
export const withAiEnvoyShown = (
  record: AiEnvoyShownRecord | undefined,
  seasonId: string,
  aiPlayerId: string
): { ids: string[]; seasonId: string; evicted: number } => {
  const kept = record?.aiEnvoyShownSeasonId === seasonId ? (record.aiEnvoyShownIds ?? []).filter((id) => id !== aiPlayerId) : [];
  const ids = [...kept, aiPlayerId];
  const evicted = Math.max(0, ids.length - AI_ENVOY_MAX_SHOWN);
  return { ids: ids.slice(evicted), seasonId, evicted };
};

/** FNV-1a: a stable small hash, so the same House always picks the same name and lines. */
export const aiEnvoyHash = (text: string): number => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
};

/**
 * The House's head, who speaks through the envoy: a given name (the AI's name
 * before Houses were named, else one picked by id) and the House's surname.
 */
export const aiEnvoyNoble = (aiPlayerId: string, houseName: string): { name: string; title: string } => {
  const given = legacySeasonalAiNameForId(aiPlayerId) ??
    LEGACY_SEASONAL_AI_NAMES[aiEnvoyHash(aiPlayerId) % LEGACY_SEASONAL_AI_NAMES.length]!;
  const house = houseName.trim() || "House";
  const surname = house.replace(/^House\s+/i, "").trim();
  return { name: surname && surname !== house ? `${given} ${surname}` : given, title: `Head of ${house.startsWith("House") ? house : `House ${house}`}` };
};
