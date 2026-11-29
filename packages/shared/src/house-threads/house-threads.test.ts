import { describe, expect, it } from "vitest";

import { ClientMessageSchema } from "../messages/messages.js";
import { OFFER_NOTE_REFUSED_MESSAGE } from "../diplomacy-offer-notes/diplomacy-offer-notes.js";
import { HouseThreadPayloadSchema, HouseThreadsSummaryPayloadSchema } from "./house-thread-messages.js";
import {
  HOUSE_ACTIVE_TODAY_MS,
  HOUSE_ACTIVE_WEEK_MS,
  HOUSE_MESSAGE_MAX_LENGTH,
  cleanHouseMessage,
  houseActivityFor,
  houseMessageRefusal,
  isAiHouseId,
  isDepartedHouseId
} from "./house-threads.js";

// First-15 round 4 owner decision: per-House message threads.
describe("house messages", () => {
  it("cleans like an offer note but keeps up to 280 characters", () => {
    expect(cleanHouseMessage("  <b>Hold</b>\n the  pass ")).toBe("b Hold /b the pass");
    expect(cleanHouseMessage("x".repeat(400))).toHaveLength(HOUSE_MESSAGE_MAX_LENGTH);
    expect(cleanHouseMessage("a​b")).toBe("ab");
    expect(cleanHouseMessage("   ")).toBeUndefined();
  });

  it("refuses empty messages and blocklisted words, word by word", () => {
    expect(houseMessageRefusal("  ")).toBe("Write a message first.");
    expect(houseMessageRefusal("you are a f​uck")).toBe(OFFER_NOTE_REFUSED_MESSAGE);
    expect(houseMessageRefusal("ｆｕｃｋ off")).toBe(OFFER_NOTE_REFUSED_MESSAGE);
    expect(houseMessageRefusal("Let's hold the pass")).toBeUndefined();
  });

  it("reports activity only as today or this week", () => {
    const now = 10 * HOUSE_ACTIVE_WEEK_MS;
    expect(houseActivityFor(now - 1_000, now)).toBe("today");
    expect(houseActivityFor(now - HOUSE_ACTIVE_TODAY_MS, now)).toBe("week");
    expect(houseActivityFor(now - HOUSE_ACTIVE_WEEK_MS, now)).toBeUndefined();
    expect(houseActivityFor(undefined, now)).toBeUndefined();
  });

  it("recognises seasonal AI ids only", () => {
    expect(isAiHouseId("ai-3")).toBe(true);
    expect(isAiHouseId("player-ai-3")).toBe(false);
  });

  it("recognises the ids account erasure leaves behind", () => {
    expect(isDepartedHouseId("deleted-3f1c")).toBe(true);
    expect(isDepartedHouseId("p1")).toBe(false);
  });

  it("accepts the thread client messages and caps the wire text", () => {
    expect(ClientMessageSchema.safeParse({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "hi" }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "x".repeat(HOUSE_MESSAGE_MAX_LENGTH * 4 + 1) }).success).toBe(false);
    expect(ClientMessageSchema.safeParse({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "HOUSE_THREAD_READ", targetPlayerId: "p2" }).success).toBe(true);
    expect(ClientMessageSchema.safeParse({ type: "HOUSE_THREADS_SYNC" }).success).toBe(true);
  });

  it("validates thread and summary payloads", () => {
    expect(HouseThreadPayloadSchema.safeParse({ type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true,
      entries: [{ id: 1, fromPlayerId: "p2", at: 5, kind: "offer", offer: "truce", text: "Peace?" }] }).success).toBe(true);
    expect(HouseThreadsSummaryPayloadSchema.safeParse({ type: "HOUSE_THREADS_SUMMARY", unread: { p2: 3 }, activity: { p2: "today" } }).success).toBe(true);
    expect(HouseThreadsSummaryPayloadSchema.safeParse({ type: "HOUSE_THREADS_SUMMARY", unread: {}, activity: { p2: "online" } }).success).toBe(false);
  });
});
