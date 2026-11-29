import { describe, expect, it } from "vitest";
import { CommandRateLimiter, rejectIfCommandRateLimited } from "./command-rate-limiter.js";
import { DurableCommandTypeSchema } from "@border-empires/client-protocol";
import { RATE_LIMITED_COMMAND_TYPES } from "@border-empires/shared";

describe("CommandRateLimiter", () => {
  it("allows a burst up to capacity, then throttles the next command", () => {
    const limiter = new CommandRateLimiter({ capacity: 3, refillPerSecond: 1 });
    const now = 1_000_000;
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
    const fourth = limiter.tryConsume("p1", now);
    expect(fourth.allowed).toBe(false);
    expect(fourth.retryAfterMs).toBeGreaterThan(0);
  });

  it("refills tokens over time at the configured rate", () => {
    const limiter = new CommandRateLimiter({ capacity: 2, refillPerSecond: 2 });
    const t0 = 1_000_000;
    expect(limiter.tryConsume("p1", t0).allowed).toBe(true);
    expect(limiter.tryConsume("p1", t0).allowed).toBe(true);
    expect(limiter.tryConsume("p1", t0).allowed).toBe(false);

    // 500ms later at 2 tokens/sec -> 1 token refilled.
    expect(limiter.tryConsume("p1", t0 + 500).allowed).toBe(true);
    expect(limiter.tryConsume("p1", t0 + 500).allowed).toBe(false);
  });

  it("pruneRefilled drops only buckets that are full again, so the map stays bounded without resetting a throttle", () => {
    const limiter = new CommandRateLimiter({ capacity: 2, refillPerSecond: 1 });
    const t0 = 1_000_000;
    limiter.tryConsume("p1", t0);
    limiter.tryConsume("p1", t0);
    limiter.tryConsume("p2", t0);
    expect(limiter.pruneRefilled(t0 + 1_000)).toBe(1); // p2 refilled; p1 still has a token to regain
    expect(limiter.trackedPlayerCount).toBe(1);
    expect(limiter.tryConsume("p1", t0 + 1_000).allowed).toBe(true);
    expect(limiter.tryConsume("p1", t0 + 1_000).allowed).toBe(false);
  });

  it("tracks each player independently", () => {
    const limiter = new CommandRateLimiter({ capacity: 1, refillPerSecond: 1 });
    const now = 1_000_000;
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
    expect(limiter.tryConsume("p1", now).allowed).toBe(false);
    expect(limiter.tryConsume("p2", now).allowed).toBe(true);
  });

  it("releasePlayer evicts the bucket so a reconnecting player starts fresh (bounded map -- see state-and-persistence-discipline.md)", () => {
    const limiter = new CommandRateLimiter({ capacity: 1, refillPerSecond: 1 });
    const now = 1_000_000;
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
    expect(limiter.tryConsume("p1", now).allowed).toBe(false);
    expect(limiter.trackedPlayerCount).toBe(1);

    limiter.releasePlayer("p1");
    expect(limiter.trackedPlayerCount).toBe(0);
    expect(limiter.tryConsume("p1", now).allowed).toBe(true);
  });

  it("never exceeds capacity even after a very long idle period", () => {
    const limiter = new CommandRateLimiter({ capacity: 5, refillPerSecond: 10 });
    const t0 = 1_000_000;
    limiter.tryConsume("p1", t0);
    // Simulate a huge time jump (e.g. reconnect after hours).
    const decision = limiter.tryConsume("p1", t0 + 999_000_000);
    expect(decision.allowed).toBe(true);
    // Bucket should be capped at capacity - 1 after this consume, not overflowed.
    let consumed = 1;
    while (limiter.tryConsume("p1", t0 + 999_000_000).allowed) consumed++;
    expect(consumed).toBe(5);
  });
});

describe("rejectIfCommandRateLimited", () => {
  it("echoes the rejected message so the client can re-send it instead of losing it", () => {
    const limiter = new CommandRateLimiter({ capacity: 1, refillPerSecond: 1 });
    const sent: unknown[] = [];
    const args = {
      limiter, playerId: "p1", commandType: "DEV_QUEUE_ENQUEUE", rejectedMessage: { type: "DEV_QUEUE_ENQUEUE", kind: "SETTLE", x: 1, y: 2 }, nowMs: 1_000,
      socket: {} as import("ws").WebSocket, sendJson: (_socket: unknown, payload: unknown) => { sent.push(payload); }, recordGatewayEvent: () => {}
    };
    expect(rejectIfCommandRateLimited(args)).toBe(false);
    expect(rejectIfCommandRateLimited(args)).toBe(true);
    expect(sent[0]).toMatchObject({ type: "ERROR", code: "COMMAND_RATE_LIMITED", rejected: { type: "DEV_QUEUE_ENQUEUE", kind: "SETTLE", x: 1, y: 2 } });
  });
});

describe("shared rate-limit contract the client paces against", () => {
  it("lists exactly the durable commands this limiter counts (all but ATTACK/EXPAND)", () => {
    const expected = DurableCommandTypeSchema.options.filter((type) => type !== "ATTACK" && type !== "EXPAND");
    expect([...RATE_LIMITED_COMMAND_TYPES].sort()).toEqual([...expected].sort());
  });
});
