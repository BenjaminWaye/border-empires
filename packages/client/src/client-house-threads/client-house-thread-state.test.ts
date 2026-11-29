import { describe, expect, it } from "vitest";

import {
  MAX_CACHED_HOUSE_THREADS,
  applyHouseThreadMessage,
  createInitialHouseThreadState,
  houseActivityOf,
  houseThreadUnreadTotal
} from "./client-house-thread-state.js";
import { diplomacyContactIds } from "../client-alliance/client-met-players.js";

const fresh = () => ({ me: "p1", ...createInitialHouseThreadState() });
const message = (id: number, fromPlayerId: string, text = `m${id}`) => ({ id, fromPlayerId, at: id, kind: "message" as const, text });

// First-15 round 4 owner decision: per-House threads with an unread badge and an "active recently" dot.
describe("house thread client state", () => {
  it("takes unread counts and activity from the summary and totals them for the Diplomacy badge", () => {
    const state = fresh();
    expect(applyHouseThreadMessage(state, { type: "HOUSE_THREADS_SUMMARY", unread: { p2: 2, p3: 1 }, activity: { p2: "today", p3: "week" } })).toBe(true);
    expect(houseThreadUnreadTotal(state)).toBe(3);
    expect(houseActivityOf(state, "p3")).toBe("week");
    expect(houseActivityOf(state, "p4")).toBeUndefined();
    // AI Houses always read as active, so the dot doesn't single them out.
    expect(houseActivityOf(state, "ai-2")).toBe("today");
  });

  it("counts a new message from another House as unread, but not your own messages or offers", () => {
    const state = fresh();
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(1, "p2") });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(2, "p1") });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: { id: 3, fromPlayerId: "p2", at: 3, kind: "offer", offer: "truce" } });
    expect(state.houseThreads.unread.get("p2")).toBe(1);
  });

  it("opening a thread stores it and clears its unread count; new entries append once, in order", () => {
    const state = fresh();
    state.houseThreads.unread.set("p2", 4);
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [message(1, "p2")] });
    expect(state.houseThreads.unread.has("p2")).toBe(false);
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(3, "p1") });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(3, "p1") });
    expect(state.houseThreads.threads.get("p2")?.entries.map((entry) => entry.id)).toEqual([1, 3]);
  });

  it("keeps a refused message's text for the composer and drops it once a message is delivered", () => {
    const state = fresh();
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [] });
    state.houseThreads.pendingText.set("p2", "Hold the pass");
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_REFUSED", otherPlayerId: "p2", message: "You're sending messages too fast. Wait a moment.", retryAfterMs: 5_000 });
    expect(state.houseThreads.threads.get("p2")).toMatchObject({ refusal: "You're sending messages too fast. Wait a moment.", refusedText: "Hold the pass" });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(5, "p1") });
    expect(state.houseThreads.threads.get("p2")?.refusal).toBeUndefined();
  });

  it("keeps only the most recently opened threads in memory", () => {
    const state = fresh();
    for (let i = 0; i < MAX_CACHED_HOUSE_THREADS + 2; i += 1) applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: `p${i + 10}`, canMessage: true, entries: [] });
    expect(state.houseThreads.threads.size).toBe(MAX_CACHED_HOUSE_THREADS);
    expect(state.houseThreads.threads.has("p10")).toBe(false);
  });

  it("ignores malformed payloads and other messages", () => {
    const state = fresh();
    expect(applyHouseThreadMessage(state, { type: "HOUSE_THREADS_SUMMARY", unread: { p2: -1 }, activity: {} })).toBe(true);
    expect(houseThreadUnreadTotal(state)).toBe(0);
    expect(applyHouseThreadMessage(state, { type: "TRUCE_UPDATE" })).toBe(false);
  });

  // Regression (first-15 r4, pt-diplomat): messaging a House left it under "Not met yet".
  it("counts a House a message went to or came from as met", () => {
    const state = fresh();
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: message(1, "p1") });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD", otherPlayerId: "p3", canMessage: true, entries: [message(2, "p3")] });
    applyHouseThreadMessage(state, { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p4", entry: { id: 3, fromPlayerId: "p1", at: 3, kind: "offer", offer: "truce" } });
    expect(diplomacyContactIds({ me: "p1", houseThreads: state.houseThreads })).toEqual(["p2", "p3"]);
  });
});
