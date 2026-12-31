// First contact (first-15 round 4, owner decisions 2026-11-29): the first time
// a human player sees land held by another House, that House's card arrives.
// An AI House sends an envoy, in character, with a proposal at the price its
// diplomacy would take; a human House's card offers "Write to them". The
// client asks for it (AI_ENVOY_REQUEST, with the tile it saw) for every House
// alike, so it can't tell AI from human except by the card's content. The
// gateway checks this player hasn't had that House's card this Sector
// Contest, records it on the player's profile, asks the simulation for a
// short look at the House's border around that tile (AI_ENVOY_REVEAL,
// validated there against the player's vision), and answers AI_ENVOY.
// It also comes from a House that saw the player's land first (owner decision
// 2026-12-27): the simulation sends HOUSES_SAW_YOU, and the client asks for that
// House's card without a tile. Such a card has no anchor and shows no border:
// it says only a rough compass direction (owner decision 2026-12-30), because
// where the House is stays the player's to find.
// No backfill: on the first load after this shipped, the client sends the
// Houses it can already see (AI_ENVOY_SEED); a player with no record yet has
// them recorded as met without any card. The AI card's buttons send the
// existing TRUCE_REQUEST / ALLIANCE_REQUEST (or open the deal screen), so the
// AI re-prices every deal itself. AI_ENVOY_ANSWER says which button was
// pressed: counted, and refusing a demand lowers that AI's attitude a step.
import { z } from "zod";

import type { CompassDirection } from "../compass-direction/compass-direction.js";
import { LEGACY_SEASONAL_AI_NAMES, legacySeasonalAiNameForId } from "../seasonal-ai-names/seasonal-ai-names.js";

/** How an envoy speaks: a demand for fealty, an offer of truce, or an offer of trade. */
export const AI_ENVOY_VOICES = ["DEMAND", "TRUCE", "TRADE"] as const;
export type AiEnvoyVoice = (typeof AI_ENVOY_VOICES)[number];

export const AI_ENVOY_ANSWERS = ["ACCEPTED", "REFUSED", "LATER"] as const;
export type AiEnvoyAnswer = (typeof AI_ENVOY_ANSWERS)[number];

/** The look an envoy grants at the House's border: the waystation VISION look's radius and time. */
export const AI_ENVOY_REVEAL_RADIUS = 5;
export const AI_ENVOY_REVEAL_TTL_MS = 5 * 60_000;
/** Houses remembered per player per Sector Contest: above any sector's House count, so the cap never drops a real one. */
export const AI_ENVOY_MAX_SHOWN = 256;

const coordinate = z.number().int().min(0).max(100_000);
export const AiEnvoyRequestMessageSchema = z.object({
  type: z.literal("AI_ENVOY_REQUEST"),
  targetPlayerId: z.string().min(1).max(64),
  // The tile the player saw; both absent when the House saw the player first.
  x: coordinate.optional(),
  y: coordinate.optional()
});
export const AiEnvoyAnswerMessageSchema = z.object({
  type: z.literal("AI_ENVOY_ANSWER"),
  targetPlayerId: z.string().min(1).max(64),
  answer: z.enum(AI_ENVOY_ANSWERS),
  // False when a demanding House's card asked for nothing (it offered a truce, or no deal at all): refusing is free.
  demanded: z.boolean().optional()
});
/** The Houses already in sight on the first map load: recorded as met, with no card, for a player with no record yet. */
export const AiEnvoySeedMessageSchema = z.object({
  type: z.literal("AI_ENVOY_SEED"),
  targetPlayerIds: z.array(z.string().min(1).max(64)).max(AI_ENVOY_MAX_SHOWN)
});
export const AI_ENVOY_CLIENT_MESSAGE_SCHEMAS = [AiEnvoyRequestMessageSchema, AiEnvoyAnswerMessageSchema, AiEnvoySeedMessageSchema] as const;

type FirstContactBase = {
  type: "AI_ENVOY";
  targetPlayerId: string;
  houseName: string;
  /** The tile the player saw, for "Show on map"; absent when the House saw the player first. */
  anchor?: { x: number; y: number };
};

/** An AI House's envoy. Prices are whole coin; a negative truce price is what the AI would pay. */
export type AiEnvoyAiPayload = FirstContactBase & {
  kind: "AI";
  noble: { name: string; title: string };
  voice: AiEnvoyVoice;
  /** The House's fixed temperament ("Warlike") and, when it could be read, its attitude to you ("Cautious"). */
  temperament: string;
  attitude?: string;
  /** Absent when the AI couldn't be read right now: the card then offers the deal screen. */
  prices?: { truce12: number | null; alliance: number | null };
  truceRefusal?: string;
  allianceRefusal?: string;
};

/** A human House's first-contact card: who they are, and "Write to them". */
export type AiEnvoyHousePayload = FirstContactBase & { kind: "HOUSE"; title: string };

/** The gateway's AI_ENVOY reply. */
export type AiEnvoyPayload = AiEnvoyAiPayload | AiEnvoyHousePayload;

/** Simulation to client: Houses that have seen the player's land; each may owe a first-contact card. */
export const HOUSES_SAW_YOU_MESSAGE_TYPE = "HOUSES_SAW_YOU";
/** `directions`: roughly which way each House's base lies from the player's (owner, 2026-12-30), never how far or where. Left out for a House with no base standing. */
export type HousesSawYouPayload = { type: typeof HOUSES_SAW_YOU_MESSAGE_TYPE; houseIds: string[]; directions?: Record<string, CompassDirection> };

/** The player's envoys for one Sector Contest, as stored on the profile. */
export type AiEnvoyShownRecord = { aiEnvoyShownIds?: string[]; aiEnvoyShownSeasonId?: string };

/** Whether this AI's envoy was already shown to the player in `seasonId`. */
export const aiEnvoyAlreadyShown = (record: AiEnvoyShownRecord | undefined, seasonId: string, aiPlayerId: string): boolean =>
  record?.aiEnvoyShownSeasonId === seasonId && (record.aiEnvoyShownIds ?? []).includes(aiPlayerId);

/**
 * The record after recording `houseIds` as met: another season starts over, and past
 * AI_ENVOY_MAX_SHOWN the oldest are dropped (`evicted` counts them).
 */
export const withAiEnvoyShown = (
  record: AiEnvoyShownRecord | undefined,
  seasonId: string,
  houseIds: string | readonly string[]
): { ids: string[]; seasonId: string; evicted: number } => {
  const adding = [...new Set(typeof houseIds === "string" ? [houseIds] : houseIds)];
  const kept = record?.aiEnvoyShownSeasonId === seasonId ? (record.aiEnvoyShownIds ?? []).filter((id) => !adding.includes(id)) : [];
  const ids = [...kept, ...adding];
  const evicted = Math.max(0, ids.length - AI_ENVOY_MAX_SHOWN);
  return { ids: ids.slice(evicted), seasonId, evicted };
};

/** "Head of House X" (a House name without "House " gets it). */
export const houseHeadTitle = (houseName: string): string => {
  const house = houseName.trim() || "House";
  return `Head of ${/^House\b/i.test(house) ? house : `House ${house}`}`;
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
  return { name: surname && surname !== house ? `${given} ${surname}` : given, title: houseHeadTitle(house) };
};
