import { describe, expect, it } from "vitest";
import type { WebSocket } from "ws";

import {
  HOUSE_MESSAGE_DEPARTED_REASON,
  HOUSE_MESSAGE_GUEST_REASON,
  HOUSE_MESSAGE_GUEST_RECIPIENT_REASON,
  HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE,
  type ClientMessage
} from "@border-empires/shared";
import { createHouseThreadService } from "./house-thread-service.js";
import { InMemoryHouseThreadStore } from "./house-thread-store.js";

const HOUR = 60 * 60_000;
const players = new Map([["p1", "Lena"], ["p2", "Linnea"], ["p3", "Oskar"], ["guest-1", "House Ashgrove"], ["ai-1", "House Alden"]].map(([id, name]) => [id!, { id: id!, name: name! }]));

const setup = (options: { now?: number; live?: string[]; random?: () => number } = {}) => {
  let now = options.now ?? 100 * 24 * HOUR;
  const sent: unknown[] = [];
  const fanned: Array<[string, unknown]> = [];
  const store = new InMemoryHouseThreadStore();
  const timers: Array<{ task: () => void; delayMs: number; cleared: boolean }> = [];
  const service = createHouseThreadService({
    store,
    resolvePlayerById: (id) => players.get(id),
    isAiPlayer: () => false,
    hasLiveSocket: (id) => (options.live ?? []).includes(id),
    lastSeen: async () => [{ playerId: "p2", lastSeenAt: now - 2 * HOUR }, { playerId: "p3", lastSeenAt: now - 3 * 24 * HOUR }, { playerId: "gone", lastSeenAt: now }],
    sendJson: (_socket, payload) => sent.push(payload),
    fanoutPlayerPayloads: (payloads) => { for (const [id, list] of payloads) for (const payload of list) fanned.push([id, payload]); },
    recordGatewayEvent: () => undefined,
    now: () => now,
    isGuestHouse: async (id) => id === "guest-1",
    random: options.random ?? (() => 0.99),
    setTimer: (task, delayMs) => {
      const timer = { task, delayMs, cleared: false };
      timers.push(timer);
      return { clear: () => { timer.cleared = true; } };
    }
  });
  const socket = {} as WebSocket;
  const handle = (message: ClientMessage, playerId = "p1", isGuest = false) => service.handle(message, playerId, isGuest, socket);
  return { store, service, sent, fanned, handle, timers, advance: (ms: number) => { now += ms; } };
};

describe("house thread messages", () => {
  it("delivers a cleaned message to both Houses and leaves it unread only for the recipient", async () => {
    const { handle, fanned, store } = setup();
    expect(await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "  Hold the <pass>  " })).toBe(true);
    expect(fanned).toEqual([
      ["p1", { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p2", entry: expect.objectContaining({ fromPlayerId: "p1", kind: "message", text: "Hold the pass" }) }],
      ["p2", { type: "HOUSE_THREAD_ENTRY", otherPlayerId: "p1", entry: expect.objectContaining({ text: "Hold the pass" }) }]
    ]);
    expect(store.unreadCounts("p2").get("p1")).toBe(1);
    expect(store.unreadCounts("p1").size).toBe(0);
  });

  it("refuses guest senders, guest recipients, departed Houses, unknown Houses, yourself, empty and uncivil messages, storing nothing", async () => {
    const { handle, sent, store } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "hi" }, "p1", true);
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "guest-1", text: "hi" });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "deleted-4b1e", text: "hi" });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "nobody", text: "hi" });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "hi" });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "  \n " });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "f​uck you" });
    expect(sent.map((payload) => (payload as { message: string }).message)).toEqual([
      HOUSE_MESSAGE_GUEST_REASON,
      HOUSE_MESSAGE_GUEST_RECIPIENT_REASON,
      HOUSE_MESSAGE_DEPARTED_REASON,
      "That House isn't in this contest.",
      "That House isn't in this contest.",
      "Write a message first.",
      "Keep your message civil."
    ]);
    expect(store.entryCount()).toBe(0);
  });

  it("rate limits each House to 10 messages a minute, then refills", async () => {
    const { handle, sent, store, advance } = setup();
    for (let i = 0; i < HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE + 1; i += 1) await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: i % 2 ? "p2" : "p3", text: `m${i}` });
    expect(store.entryCount()).toBe(HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE);
    expect(sent).toEqual([expect.objectContaining({ type: "HOUSE_THREAD_REFUSED", retryAfterMs: expect.any(Number) })]);
    // Another House is not throttled by p1's burst.
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "reply" }, "p2");
    expect(store.entryCount()).toBe(HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE + 1);
    advance(6_000);
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p2", text: "later" });
    expect(store.entryCount()).toBe(HOUSE_MESSAGE_RATE_LIMIT_PER_MINUTE + 2);
  });

  it("opens a thread with its entries, marks it read, and hides the input for guests on either side and departed Houses", async () => {
    const { handle, sent, store } = setup();
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "Truce?" }, "p2");
    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" });
    expect(sent[0]).toEqual({ type: "HOUSE_THREAD", otherPlayerId: "p2", canMessage: true, entries: [expect.objectContaining({ text: "Truce?" })] });
    expect(store.unreadCounts("p1").size).toBe(0);
    // An AI House takes messages like anyone: nothing in its thread gives it away.
    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "ai-1" });
    expect(sent[1]).toEqual({ type: "HOUSE_THREAD", otherPlayerId: "ai-1", canMessage: true, entries: [] });
    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "p2" }, "p1", true);
    expect(sent[2]).toMatchObject({ canMessage: false, blockedReason: HOUSE_MESSAGE_GUEST_REASON });
    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "guest-1" });
    expect(sent[3]).toMatchObject({ canMessage: false, blockedReason: HOUSE_MESSAGE_GUEST_RECIPIENT_REASON });
    await handle({ type: "HOUSE_THREAD_OPEN", targetPlayerId: "deleted-4b1e" });
    expect(sent[4]).toMatchObject({ otherPlayerId: "deleted-4b1e", canMessage: false, blockedReason: HOUSE_MESSAGE_DEPARTED_REASON });
  });

  it("summarises unread counts and coarse activity for Houses in this contest only", async () => {
    const { handle, sent } = setup({ live: ["p3"] });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "p1", text: "hi" }, "p2");
    await handle({ type: "HOUSE_THREADS_SYNC" });
    // p3 was last seen 3 days ago but is connected now; "gone" is not in this contest; p1 is the viewer.
    expect(sent[0]).toEqual({ type: "HOUSE_THREADS_SUMMARY", unread: { p2: 1 }, activity: { p2: "today", p3: "today" } });
  });

  it("ignores other messages", async () => {
    const { handle } = setup();
    expect(await handle({ type: "TRUCE_CANCEL", requestId: "r" })).toBe(false);
  });

  it("delivers messages to AI Houses; a lucky roll brings one in-character reply minutes later", async () => {
    const rolls = [0.1, 0.5, 0];
    const { handle, store, timers, advance } = setup({ random: () => rolls.shift() ?? 0 });
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "ai-1", text: "Truce?" });
    expect(store.list("p1", "ai-1")).toHaveLength(1);
    expect(timers).toHaveLength(1);
    expect(timers[0]!.delayMs).toBeGreaterThanOrEqual(3 * 60_000);
    // A second message while the reply is pending doesn't roll again.
    await handle({ type: "HOUSE_THREAD_SEND", targetPlayerId: "ai-1", text: "Hello?" });
    expect(timers).toHaveLength(1);
    advance(timers[0]!.delayMs);
    timers[0]!.task();
    const reply = store.list("p1", "ai-1").at(-1);
    expect(reply).toMatchObject({ fromPlayerId: "ai-1", kind: "message" });
    expect(store.unreadCounts("p1").get("ai-1")).toBe(1);
  });
});
