import { describe, expect, it } from "vitest";
import { createRecentGatewayEventLog, type RecentGatewayEvent } from "./recent-gateway-events.js";

const ev = (at: number, level: RecentGatewayEvent["level"], event = "e"): RecentGatewayEvent => ({ at, level, event, payload: {} });

describe("createRecentGatewayEventLog", () => {
  it("keeps warnings and errors after info traffic has rolled them out of the full buffer", () => {
    const log = createRecentGatewayEventLog({ all: 3, notable: 2 });
    log.record(ev(1, "warn"));
    for (let at = 2; at <= 6; at += 1) log.record(ev(at, "info"));
    expect(log.all.map((e) => e.at)).toEqual([4, 5, 6]);
    expect(log.notable.map((e) => e.at)).toEqual([1]);
  });

  it("bounds the notable buffer and mutates both arrays in place", () => {
    const log = createRecentGatewayEventLog({ all: 10, notable: 2 });
    const { all, notable } = log;
    log.record(ev(1, "warn"));
    log.record(ev(2, "error"));
    log.record(ev(3, "warn"));
    expect(notable.map((e) => e.at)).toEqual([2, 3]);
    expect(all).toHaveLength(3);
  });

  it("counts named events since a time", () => {
    const log = createRecentGatewayEventLog();
    log.record(ev(1, "warn", "QUEUE_PERSIST_FAILED"));
    log.record(ev(5, "warn", "QUEUE_PERSIST_FAILED"));
    log.record(ev(6, "warn", "other"));
    expect(log.countSince("QUEUE_PERSIST_FAILED", 2)).toBe(1);
  });

  it("captures the warned player's info events from just before the warning, once", () => {
    const log = createRecentGatewayEventLog({ all: 100 });
    const p = (at: number, level: RecentGatewayEvent["level"], playerId: string): RecentGatewayEvent => ({ at, level, event: "e", payload: { playerId } });
    log.record(p(1_000, "info", "player-1"));
    log.record(p(15_000, "info", "player-1"));
    log.record(p(15_500, "info", "player-2"));
    log.record(p(16_000, "warn", "player-1"));
    log.record(p(16_500, "warn", "player-1"));
    log.record({ at: 17_000, level: "warn", event: "global", payload: {} });
    expect(log.leadUp.map((e) => e.at)).toEqual([15_000]);
  });
});
