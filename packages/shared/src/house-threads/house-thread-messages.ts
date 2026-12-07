import { z } from "zod";

import { HOUSE_ACTIVITY_BUCKETS, HOUSE_THREAD_MAX_ENTRIES, HouseMessageTextSchema, HouseThreadEntrySchema } from "./house-threads.js";

// Wire messages for per-House threads (house-threads.ts). Kept beside messages.ts, which is at the file-line limit.

const PlayerIdSchema = z.string().min(1).max(128);

/** Opens the thread with a House: the gateway answers HOUSE_THREAD and marks it read. */
export const HouseThreadOpenMessageSchema = z.object({ type: z.literal("HOUSE_THREAD_OPEN"), targetPlayerId: PlayerIdSchema });
/** Sends one message; the gateway answers with HOUSE_THREAD_ENTRY to both Houses, or HOUSE_THREAD_REFUSED. */
export const HouseThreadSendMessageSchema = z.object({ type: z.literal("HOUSE_THREAD_SEND"), targetPlayerId: PlayerIdSchema, text: HouseMessageTextSchema });
/** Marks a thread read (an entry arrived while it was open). */
export const HouseThreadReadMessageSchema = z.object({ type: z.literal("HOUSE_THREAD_READ"), targetPlayerId: PlayerIdSchema });
/** Asks for HOUSE_THREADS_SUMMARY: unread counts and how recently each House was active. */
export const HouseThreadsSyncMessageSchema = z.object({ type: z.literal("HOUSE_THREADS_SYNC") });

/** For ClientMessageSchema's union. */
export const HOUSE_THREAD_CLIENT_MESSAGE_SCHEMAS = [
  HouseThreadOpenMessageSchema,
  HouseThreadSendMessageSchema,
  HouseThreadReadMessageSchema,
  HouseThreadsSyncMessageSchema
] as const;

export const HOUSE_THREAD_CLIENT_MESSAGE_TYPES = ["HOUSE_THREAD_OPEN", "HOUSE_THREAD_SEND", "HOUSE_THREAD_READ", "HOUSE_THREADS_SYNC"] as const;

/** Gateway → client: the whole thread (oldest first) and whether this viewer can write in it. */
export const HouseThreadPayloadSchema = z.object({
  type: z.literal("HOUSE_THREAD"),
  otherPlayerId: PlayerIdSchema,
  entries: z.array(HouseThreadEntrySchema).max(HOUSE_THREAD_MAX_ENTRIES),
  canMessage: z.boolean(),
  /** One line saying why the input is hidden (an AI House, a guest viewer). */
  blockedReason: z.string().max(200).optional(),
  /** The viewer has blocked this House (house-safety.ts): the thread offers Unblock instead of Block. */
  blockedByMe: z.boolean().optional()
});
export type HouseThreadPayload = z.infer<typeof HouseThreadPayloadSchema>;

/** Gateway → both Houses: one new entry (a message, or an offer between them). */
export const HouseThreadEntryPayloadSchema = z.object({
  type: z.literal("HOUSE_THREAD_ENTRY"),
  otherPlayerId: PlayerIdSchema,
  entry: HouseThreadEntrySchema
});

/** Gateway → sender: a message that was not sent, and why (kept in the composer). */
export const HouseThreadRefusedPayloadSchema = z.object({
  type: z.literal("HOUSE_THREAD_REFUSED"),
  otherPlayerId: PlayerIdSchema,
  message: z.string().max(200),
  retryAfterMs: z.number().int().nonnegative().optional()
});

/** Gateway → client: unread messages per House and each human House's coarse activity. */
export const HouseThreadsSummaryPayloadSchema = z.object({
  type: z.literal("HOUSE_THREADS_SUMMARY"),
  unread: z.record(PlayerIdSchema, z.number().int().nonnegative()),
  activity: z.record(PlayerIdSchema, z.enum(HOUSE_ACTIVITY_BUCKETS))
});
export type HouseThreadsSummaryPayload = z.infer<typeof HouseThreadsSummaryPayloadSchema>;
