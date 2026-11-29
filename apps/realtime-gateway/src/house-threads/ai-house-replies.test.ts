import { describe, expect, it } from "vitest";

import { HOUSE_MESSAGE_MAX_LENGTH, houseMessageRefusal } from "@border-empires/shared";
import {
  AI_REPLY_COOLDOWN_MS,
  AI_REPLY_DELAY_MAX_MS,
  AI_REPLY_DELAY_MIN_MS,
  AI_REPLY_LINES,
  aiHouseReplyDiagnostics,
  aiReplyVoiceFor,
  createAiHouseReplies
} from "./ai-house-replies.js";
import { InMemoryHouseThreadStore } from "./house-thread-store.js";

// Owner decision (First-15 round 4): AI Houses take messages and now and then answer like a busy noble.
const setup = (rolls: number[], options: { live?: string[] } = {}) => {
  let now = 1_000_000;
  const store = new InMemoryHouseThreadStore();
  const timers: Array<{ task: () => void; delayMs: number; cleared: boolean }> = [];
  const replies = createAiHouseReplies({
    store,
    hasLiveSocket: (id) => (options.live ?? []).includes(id),
    now: () => now,
    random: () => rolls.shift() ?? 0.99,
    recordGatewayEvent: () => undefined,
    setTimer: (task, delayMs) => {
      const timer = { task, delayMs, cleared: false };
      timers.push(timer);
      return { clear: () => { timer.cleared = true; } };
    }
  });
  return { store, replies, timers, advance: (ms: number) => { now += ms; } };
};

describe("AI House replies", () => {
  it("answers about 30% of rolls, after a delay of minutes, in the AI's voice", () => {
    const before = aiHouseReplyDiagnostics.sent;
    const { store, replies, timers } = setup([0.29, 0.5, 0.4]);
    replies.onMessageToAi("p1", "ai-3");
    expect(timers).toHaveLength(1);
    expect(timers[0]!.delayMs).toBeGreaterThanOrEqual(AI_REPLY_DELAY_MIN_MS);
    expect(timers[0]!.delayMs).toBeLessThan(AI_REPLY_DELAY_MAX_MS);
    expect(store.entryCount()).toBe(0);
    timers[0]!.task();
    const [reply] = store.list("p1", "ai-3");
    expect(reply).toMatchObject({ fromPlayerId: "ai-3", kind: "message" });
    expect(AI_REPLY_LINES[aiReplyVoiceFor("ai-3")]).toContain(reply!.text);
    expect(aiHouseReplyDiagnostics.sent - before).toBe(1);
  });

  it("stays silent on a missed roll and rolls at most once per thread every few hours", () => {
    const { replies, timers, advance } = setup([0.31, 0.0, 0.0, 0.0]);
    replies.onMessageToAi("p1", "ai-1");
    replies.onMessageToAi("p1", "ai-1");
    advance(AI_REPLY_COOLDOWN_MS - 1);
    replies.onMessageToAi("p1", "ai-1");
    expect(timers).toHaveLength(0);
    // Another thread rolls on its own.
    replies.onMessageToAi("p2", "ai-1");
    expect(timers).toHaveLength(1);
    advance(1);
    replies.onMessageToAi("p1", "ai-1");
    expect(timers).toHaveLength(2);
  });

  it("lets a ruler playing the AI House answer for themselves", () => {
    const { store, replies, timers } = setup([0, 0], { live: ["ai-1"] });
    replies.onMessageToAi("p1", "ai-1");
    timers[0]!.task();
    expect(store.entryCount()).toBe(0);
  });

  it("forgets threads once their cooldown passes, and cancels pending replies on stop", () => {
    const { replies, timers, advance } = setup([0.9, 0, 0]);
    replies.onMessageToAi("p1", "ai-1");
    replies.onMessageToAi("p2", "ai-1");
    expect(replies.trackedThreads()).toBe(2);
    advance(AI_REPLY_COOLDOWN_MS);
    replies.prune();
    expect(replies.trackedThreads()).toBe(1); // p2's reply is still pending
    replies.stop();
    expect(timers[0]!.cleared).toBe(true);
  });

  it("picks the voice by temperament and keeps every line short and civil", () => {
    expect(aiReplyVoiceFor("ai-1")).toBe("measured");
    expect(aiReplyVoiceFor("ai-2")).toBe("merchant");
    expect(aiReplyVoiceFor("ai-3")).toBe("warlike");
    expect(aiReplyVoiceFor("ai-4")).toBe("measured");
    expect(aiReplyVoiceFor("ai-5")).toBe("warlike");
    for (const line of Object.values(AI_REPLY_LINES).flat()) {
      expect(line.length).toBeLessThanOrEqual(Math.min(80, HOUSE_MESSAGE_MAX_LENGTH));
      expect(houseMessageRefusal(line)).toBeUndefined();
    }
  });
});
