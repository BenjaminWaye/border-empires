import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";

import {
  HOUSE_MESSAGE_BLOCKED_BY_REASON,
  HOUSE_MESSAGE_YOU_BLOCKED_REASON,
  HOUSE_REPORTS_PER_HOUR,
  type ClientMessage
} from "@border-empires/shared";
import { createHouseThreadService } from "../house-threads/house-thread-service.js";
import { InMemoryHouseThreadStore } from "../house-threads/house-thread-store.js";
import { InMemoryHouseSafetyStore } from "./house-safety-store.js";

// Block and report through the house thread service (house-safety-handler.ts), as a player's socket sees them.

const players = new Map([["p1", "Lena"], ["p2", "Linnea"], ["p3", "Oskar"]].map(([id, name]) => [id!, { id: id!, name: name! }]));

const setup = () => {
  const now = 100 * 24 * 60 * 60_000;
  const sent: Array<{ playerId: string; payload: Record<string, unknown> }> = [];
  const fanned: Array<[string, Record<string, unknown>]> = [];
  const store = new InMemoryHouseThreadStore();
  const safety = new InMemoryHouseSafetyStore();
  let current = "p1";
  const service = createHouseThreadService({
    store, safety,
    resolvePlayerById: (id) => players.get(id),
    isAiPlayer: () => false,
    hasLiveSocket: () => false,
    sendJson: (_socket, payload) => sent.push({ playerId: current, payload: payload as Record<string, unknown> }),
    fanoutPlayerPayloads: (payloads) => { for (const [id, list] of payloads) for (const payload of list) fanned.push([id, payload as Record<string, unknown>]); },
    recordGatewayEvent: () => undefined,
    now: () => now,
    random: () => 0.99,
    setTimer: () => ({ clear: () => undefined })
  });
  const handle = (message: ClientMessage, playerId = "p1", isGuest = false) => {
    current = playerId;
    return service.handle(message, playerId, isGuest, {} as WebSocket);
  };
  const last = () => sent.at(-1)?.payload;
  return { store, safety, sent, fanned, handle, last };
};

describe("blocking a House", () => {
  it("hides the blocked House's messages and offer notes from the blocker, and stops messaging both ways", async () => {
    const { store, handle, last, fanned } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "you are awful" }, "p2");
    store.append({ fromPlayerId: "p2", toPlayerId: "p1", at: 1, kind: "offer", offer: "truce", text: "nasty note" });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "hello" }, "p1");

    expect(await handle({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: true })).toBe(true);
    const thread = last()!;
    expect(thread).toMatchObject({ type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: false, blockedReason: HOUSE_MESSAGE_YOU_BLOCKED_REASON, blockedByMe: true });
    const entries = thread.entries as Array<Record<string, unknown>>;
    expect(entries.map((entry) => [entry.fromPlayerId, entry.kind, entry.text])).toEqual([["p2", "offer", undefined], ["p1", "message", "hello"]]);

    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "still there?" }, "p1");
    expect(last()).toMatchObject({ type: "HOUSE_THREAD_REFUSED", message: HOUSE_MESSAGE_YOU_BLOCKED_REASON });
    fanned.length = 0;
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "answer me" }, "p2");
    expect(last()).toMatchObject({ type: "HOUSE_THREAD_REFUSED", message: HOUSE_MESSAGE_BLOCKED_BY_REASON });
    expect(fanned).toEqual([]);

    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p1" }, "p2");
    expect(last()).toMatchObject({ canMessage: false, blockedReason: HOUSE_MESSAGE_BLOCKED_BY_REASON });
    expect(last()!.blockedByMe).toBeUndefined();
  });

  it("drops a blocked House's messages from the blocker's unread counts and live entries", async () => {
    const { store, handle, last, fanned } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "one" }, "p2");
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "two" }, "p3");
    await handle({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: true });
    await handle({ type: "HOUSE_THREADS_SYNC" });
    expect(last()).toMatchObject({ type: "HOUSE_THREADS_SUMMARY", unread: { p3: 1 } });

    fanned.length = 0;
    // An entry that still lands (an offer, or an AI reply scheduled before the block) reaches the blocker without text.
    store.append({ fromPlayerId: "p2", toPlayerId: "p1", at: 2, kind: "message", text: "sneaky" });
    store.append({ fromPlayerId: "p2", toPlayerId: "p1", at: 3, kind: "offer", offer: "trade", text: "note" });
    expect(fanned.filter(([id]) => id === "p1").map(([, payload]) => payload.entry)).toEqual([expect.not.objectContaining({ text: expect.anything() })]);
    expect(fanned.filter(([id]) => id === "p2")).toHaveLength(2);
  });

  it("unblocks, which restores the thread", async () => {
    const { handle, last } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "hi" }, "p2");
    await handle({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: true });
    await handle({ type: "HOUSE_BLOCK", targetPlayerId: "p2", blocked: false });
    expect(last()).toMatchObject({ type: "HOUSE_THREAD", canMessage: true, entries: [expect.objectContaining({ text: "hi" })] });
    expect(last()!.blockedByMe).toBeUndefined();
  });

  it("refuses to block yourself or a House not in the contest", async () => {
    const { handle, last, safety } = setup();
    await handle({ type: "HOUSE_BLOCK", targetPlayerId: "p1", blocked: true });
    expect(last()).toMatchObject({ type: "HOUSE_THREAD_REFUSED" });
    await handle({ type: "HOUSE_BLOCK", targetPlayerId: "nobody", blocked: true });
    expect(last()).toMatchObject({ type: "HOUSE_THREAD_REFUSED" });
    expect(safety.blockCount()).toBe(0);
  });
});

describe("reporting", () => {
  it("files a report on one message with its text and both names, and says so", async () => {
    const { store, safety, handle, last } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "you are awful" }, "p2");
    const entryId = store.list("p1", "p2")[0]!.id;
    expect(await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", entryId, reason: "abuse", note: "  repeated  " })).toBe(true);
    expect(last()).toMatchObject({ type: "HOUSE_REPORT_RESULT", otherPlayerId: "p2", ok: true });
    expect(safety.listReports(5)).toEqual([expect.objectContaining({
      reporterId: "p1", reportedPlayerId: "p2", reason: "abuse", entryId, entryText: "you are awful", note: "repeated", reporterName: "Lena", reportedName: "Linnea"
    })]);
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", entryId, reason: "abuse" });
    expect(last()).toMatchObject({ ok: true, message: expect.stringContaining("already") });
    expect(safety.reportCount()).toBe(1);
  });

  it("lets a guest report a House, and refuses your own message, a missing one and an unknown House", async () => {
    const { store, safety, handle, last } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "mine" }, "p1");
    const mine = store.list("p1", "p2")[0]!.id;
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", entryId: mine, reason: "abuse" });
    expect(last()).toMatchObject({ ok: false });
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", entryId: 9_999, reason: "abuse" });
    expect(last()).toMatchObject({ ok: false });
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "nobody", reason: "spam" });
    expect(last()).toMatchObject({ ok: false });
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", reason: "spam" }, "p3", true);
    expect(last()).toMatchObject({ ok: true });
    expect(safety.listReports(5)).toEqual([expect.objectContaining({ reporterId: "p3", reportedPlayerId: "p2", reason: "spam" })]);
  });

  it("rate limits reports per House", async () => {
    const { safety, handle, last } = setup();
    for (let i = 0; i < HOUSE_REPORTS_PER_HOUR; i += 1) await handle({ type: "HOUSE_REPORT", targetPlayerId: i % 2 ? "p2" : "p3", entryId: undefined, reason: "spam", note: `n${i}` });
    await handle({ type: "HOUSE_REPORT", targetPlayerId: "p2", reason: "abuse" });
    expect(last()).toMatchObject({ ok: false, message: expect.stringContaining("later") });
    expect(safety.reportCount()).toBe(2);
  });
});
