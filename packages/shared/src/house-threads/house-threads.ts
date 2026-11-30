import { z } from "zod";

import { cleanPlainTextLine, OFFER_NOTE_REFUSED_MESSAGE, plainTextLineIsBlocked } from "../diplomacy-offer-notes/diplomacy-offer-notes.js";
import { isSeasonalAiPlayerId } from "../seasonal-ai-names/seasonal-ai-names.js";

// Per-House message threads (owner decision, First-15 round 4): one thread per pair of Houses, reached from that
// House's card in Diplomacy. Short plain-text messages to any House, with the offers the two Houses sent each other
// shown inline. AI Houses take messages like anyone else and now and then answer in character (the gateway's
// ai-house-replies.ts), so a thread never gives away which Houses are AI. No bloc or global channel. The gateway stores the last HOUSE_THREAD_MAX_ENTRIES entries
// per pair for the current Sector Contest only (social store, cleared at a new contest).

/** The longest message a House can send; longer text is cut, like an offer note. */
export const HOUSE_MESSAGE_MAX_LENGTH = 280;

/** Entries (messages and offers) kept per pair of Houses; older ones are dropped as new ones arrive. */
export const HOUSE_THREAD_MAX_ENTRIES = 50;

/** Messages one House may send per minute, across all its threads (the gateway's token bucket). */
export const HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE = 10;

/** On the wire: looser than the cap, so a message that only grows past it in cleaning is cut, not refused as malformed. */
export const HouseMessageTextSchema = z.string().max(HOUSE_MESSAGE_MAX_LENGTH * 4);

/** The message as its reader will see it (cleanPlainTextLine, cut to HOUSE_MESSAGE_MAX_LENGTH); undefined when empty. */
export const cleanHouseMessage = (raw: unknown): string | undefined => cleanPlainTextLine(raw, HOUSE_MESSAGE_MAX_LENGTH);

/** Why a message can't be sent, or undefined when it can: empty, or a word on the place-name blocklist. */
export const houseMessageRefusal = (raw: unknown): string | undefined => {
  const text = cleanHouseMessage(raw);
  if (!text) return "Write a message first.";
  return plainTextLineIsBlocked(text) ? OFFER_NOTE_REFUSED_MESSAGE : undefined;
};

export const HOUSE_MESSAGE_GUEST_REASON = "Save your empire to a real account to send messages.";
/** A guest House: locked out of diplomacy, so it can't be messaged either. */
export const HOUSE_MESSAGE_GUEST_RECIPIENT_REASON = "This House can't receive messages yet";
/** A House whose account was deleted: its own messages are gone, the other side's stay. */
export const HOUSE_MESSAGE_DEPARTED_REASON = "This House has departed.";

/** Account erasure replaces a deleted account's id with "deleted-<uuid>" (scripts/account-deletion). */
export const DEPARTED_HOUSE_ID_PREFIX = "deleted-";
export const isDepartedHouseId = (playerId: string): boolean => playerId.startsWith(DEPARTED_HOUSE_ID_PREFIX);
export const DEPARTED_HOUSE_NAME = "a departed House";

/** Only seasonal AI ids are recognisable from the id alone; the gateway also checks its seeded AI set. */
export const isAiHouseId = (playerId: string): boolean => isSeasonalAiPlayerId(playerId);

/**
 * How recently a House was active, coarse on purpose so a card never gives away exact online times: "today"
 * within the last 24 hours, "week" within the last 7 days, otherwise nothing.
 */
export const HOUSE_ACTIVITY_BUCKETS = ["today", "week"] as const;
export type HouseActivity = (typeof HOUSE_ACTIVITY_BUCKETS)[number];
export const HOUSE_ACTIVE_TODAY_MS = 24 * 60 * 60_000;
export const HOUSE_ACTIVE_WEEK_MS = 7 * HOUSE_ACTIVE_TODAY_MS;

export const houseActivityFor = (lastActiveAt: number | undefined, nowMs: number): HouseActivity | undefined => {
  if (lastActiveAt === undefined || !Number.isFinite(lastActiveAt)) return undefined;
  const ago = nowMs - lastActiveAt;
  if (ago < HOUSE_ACTIVE_TODAY_MS) return "today";
  return ago < HOUSE_ACTIVE_WEEK_MS ? "week" : undefined;
};

export const HOUSE_THREAD_OFFER_KINDS = ["truce", "alliance", "trade"] as const;
export type HouseThreadOfferKind = (typeof HOUSE_THREAD_OFFER_KINDS)[number];

/**
 * Every kind of thread row. "accepted" / "declined" answer a truce or alliance offer, from the House that answered
 * (first-15 r4, pt-diplomat: the thread said "You offered a truce" and never that it was accepted).
 */
export const HOUSE_THREAD_ENTRY_KINDS = ["message", "offer", "accepted", "declined"] as const;
export type HouseThreadEntryKind = (typeof HOUSE_THREAD_ENTRY_KINDS)[number];

/**
 * One row of a thread. `kind: "message"` carries the cleaned text; `kind: "offer"` is an offer one House sent the
 * other, with its note as `text` when it had one; "accepted" / "declined" is the answer to one, with `offer` naming
 * what was answered. `id` increases with time within a contest.
 */
export const HouseThreadEntrySchema = z.object({
  id: z.number().int().nonnegative(),
  fromPlayerId: z.string().min(1).max(128),
  at: z.number().finite(),
  kind: z.enum(HOUSE_THREAD_ENTRY_KINDS),
  text: z.string().min(1).max(HOUSE_MESSAGE_MAX_LENGTH).optional(),
  offer: z.enum(HOUSE_THREAD_OFFER_KINDS).optional()
});
export type HouseThreadEntry = z.infer<typeof HouseThreadEntrySchema>;
