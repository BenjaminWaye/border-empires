import { z } from "zod";

// Player-safety controls for House threads (App Store guideline 1.2, Google Play UGC policy): a House can block
// another House, which hides that House's messages and offer notes from it and stops either House messaging the
// other, and can report a message or a House for review. Reports are kept server-side and listed by the gateway's
// GET /admin/house-reports. Blocks and reports outlive a Sector Contest (house-safety-store.ts in the gateway).

const PlayerIdSchema = z.string().min(1).max(128);

/** Most Houses one House can block; a block past it is refused. */
export const HOUSE_BLOCKS_MAX_PER_HOUSE = 500;

/** Reports one House can file per hour (the gateway's token bucket). */
export const HOUSE_REPORTS_PER_HOUR = 20;

/** The longest note a report can carry. */
export const HOUSE_REPORT_NOTE_MAX_LENGTH = 280;

export const HOUSE_REPORT_REASONS = ["abuse", "spam", "other"] as const;
export type HouseReportReason = (typeof HOUSE_REPORT_REASONS)[number];
export const HOUSE_REPORT_REASON_LABELS: Record<HouseReportReason, string> = { abuse: "Abusive", spam: "Spam", other: "Other" };

/** In a thread the viewer blocked: the input is hidden and this says why. */
export const HOUSE_MESSAGE_YOU_BLOCKED_REASON = "You blocked this House.";
/** In a thread where the other House blocked the viewer. Worded so it doesn't say who blocked whom. */
export const HOUSE_MESSAGE_BLOCKED_BY_REASON = "This House isn't taking messages from you.";

/** Shown under every thread's composer (store review asks for a visible no-abuse rule beside UGC). */
export const HOUSE_MESSAGE_CONDUCT_NOTE = "No abuse or harassment. Report or block a House that breaks this.";

/** Blocks or unblocks a House; the gateway answers with HOUSE_THREAD for that House. */
export const HouseBlockMessageSchema = z.object({ type: z.literal("HOUSE_BLOCK"), targetPlayerId: PlayerIdSchema, blocked: z.boolean() });
/** Reports a House, or one of its messages (`entryId`), for review; answered with HOUSE_REPORT_RESULT. */
export const HouseReportMessageSchema = z.object({
  type: z.literal("HOUSE_REPORT"),
  targetPlayerId: PlayerIdSchema,
  entryId: z.number().int().nonnegative().optional(),
  reason: z.enum(HOUSE_REPORT_REASONS),
  note: z.string().max(HOUSE_REPORT_NOTE_MAX_LENGTH * 4).optional()
});

export const HOUSE_SAFETY_CLIENT_MESSAGE_SCHEMAS = [HouseBlockMessageSchema, HouseReportMessageSchema] as const;
export const HOUSE_SAFETY_CLIENT_MESSAGE_TYPES = ["HOUSE_BLOCK", "HOUSE_REPORT"] as const;

/** Gateway → reporter: whether the report was filed, and a line to show. */
export const HouseReportResultPayloadSchema = z.object({
  type: z.literal("HOUSE_REPORT_RESULT"),
  otherPlayerId: PlayerIdSchema,
  ok: z.boolean(),
  message: z.string().max(200)
});
export type HouseReportResultPayload = z.infer<typeof HouseReportResultPayloadSchema>;
