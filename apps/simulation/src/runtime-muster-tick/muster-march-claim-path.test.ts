import { afterEach, describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { makePlayer } from "./muster-march-test-support.js";

// Regression (fast playtest run 8, pt-predator and pt-warlord): a march took a strip three tiles wide, so land a player
// could reach for about 1,100 manpower with Expand To cost 3,150 by march, more than their whole pool.
describe("empty land a march claims", () => {
  afterEach(() => vi.useRealTimers());

  const march = (dx: number, dy: number, blocked: ReadonlySet<string> = new Set(), held: Record<string, Partial<DomainTileState>> = {}, amount = 100) => {
    vi.useFakeTimers({ now: 1_000 });
    const clock = { now: 1_000 };
    const tiles: DomainTileState[] = [];
    for (let x = 5; x <= 40; x += 1) for (let y = 5; y <= 40; y += 1) tiles.push({ x, y, terrain: blocked.has(`${x},${y}`) ? "MOUNTAIN" : "LAND" });
    const at = (x: number, y: number) => tiles.find((tile) => tile.x === x && tile.y === y)!;
    for (const [key, tile] of Object.entries(held)) Object.assign(at(Number(key.split(",")[0]), Number(key.split(",")[1])), tile);
    Object.assign(at(20, 19), { ownerId: "player-1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" } });
    Object.assign(at(20, 20), { ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount, mode: "MARCH", targetX: 20 + dx, targetY: 20 + dy, updatedAt: 1_000 } });
    const runtime = new SimulationRuntime({
      now: () => clock.now,
      initialPlayers: new Map([["player-1", { ...makePlayer("player-1"), manpower: 100_000, manpowerUpdatedAt: 1_000 }], ["player-2", makePlayer("player-2")]]),
      initialState: { tiles, activeLocks: [] }
    });
    const claims = new Set<string>();
    const taken: string[] = [];
    runtime.onEvent((event: SimulationEvent) => {
      const claim = event.eventType === "COMMAND_ACCEPTED" ? event.commandId.split(":muster-march:player-1:")[1] : undefined;
      if (claim) claims.add(claim.split(":")[0]!);
      if (claim) taken.push(claim);
    });
    const target = `${20 + dx},${20 + dy}`;
    let seconds = 0;
    for (; seconds < 900 && runtime.exportState().tiles.find((tile) => `${tile.x},${tile.y}` === target)?.ownerId !== "player-1"; seconds += 1) {
      runtime.tickMuster(clock.now);
      clock.now += 1_000;
      vi.advanceTimersByTime(1_000);
    }
    return { claims, taken, arrived: seconds < 900 };
  };

  const offLine = (claims: ReadonlySet<string>, dx: number, dy: number): number =>
    Math.max(...[...claims].map((key) => {
      const [x, y] = key.split(",").map(Number);
      return Math.abs((x! - 20) * dy - (y! - 20) * dx) / Math.hypot(dx, dy);
    }));

  it.each([[10, 0], [10, 4], [8, 8]])("is one tile a step to (+%i, +%i)", (dx, dy) => {
    const { claims, arrived } = march(dx, dy);
    expect(arrived).toBe(true);
    expect(claims.size).toBe(Math.max(dx, dy));
    expect(offLine(claims, dx, dy)).toBeLessThan(1);
  });

  // Review of PR 3419: with the path tile held by a fort it can't afford, the march turned on the House beside it.
  it("steps round a held path tile over empty land before it fights the House on the other side", () => {
    const rival = { ownerId: "player-2", ownershipState: "FRONTIER" as const };
    const { taken } = march(10, 4, new Set(), { "21,20": { ...rival, ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "SETTLEMENT" }, fort: { ownerId: "player-2", status: "active", variant: "THUNDER_BASTION" } }, "21,19": rival }, 65);
    expect(taken[0]).toContain("21,21");
  });

  it("still goes round a mountain wall in the way", () => {
    const wall = new Set(Array.from({ length: 7 }, (_, i) => `25,${17 + i}`));
    const { claims, arrived } = march(10, 0, wall);
    expect(arrived).toBe(true);
    expect(claims.size).toBeLessThanOrEqual(14);
  });
});
