import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";
import { SETTLE_COST } from "@border-empires/shared";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** House "p" owns 10..18 SETTLED with an AFC at (12,12), whose reach covers the site; (15,15) is FRONTIER, optionally in a capture hold. */
const fixture = (frontier: Partial<DomainTileState> = {}) => {
  const now = 1_000;
  const timers: Array<{ at: number; callback: () => void }> = [];
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 25; x++) for (let y = 5; y <= 25; y++) {
    tiles.push({ x, y, terrain: "LAND", ...(x >= 10 && x <= 18 && y >= 10 && y <= 18 ? { ownerId: "p", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find((t) => t.x === 12 && t.y === 12)!.afc = { ownerId: "p", status: "active", activatedAt: 0 };
  Object.assign(tiles.find((t) => t.x === 15 && t.y === 15)!, { ownershipState: "FRONTIER", ...frontier });
  const runtime = new SimulationRuntime({
    now: () => now,
    scheduleAfter: (delay, callback) => { if (delay === 0) callback(); else timers.push({ at: now + delay, callback }); },
    initialPlayers: new Map([["p", buildPlayer("p", { points: 100_000, manpower: 1000, landingReserveGranted: true })]]),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  const events = collectEvents(runtime);
  let seq = 0;
  const submit = async (type: string, commandId: string): Promise<void> => {
    runtime.submitCommand({ type: type as CommandEnvelope["type"], commandId, playerId: "p", sessionId: "s", clientSeq: ++seq, issuedAt: now, payloadJson: JSON.stringify({ x: 15, y: 15 }) });
    await flush();
  };
  const build = (): Promise<void> => submit("BUILD_AFC", "build-afc");
  const site = () => runtime.exportState().tiles.find((t) => t.x === 15 && t.y === 15);
  const player = () => runtime.exportState().players.find((entry) => entry.id === "p")!;
  // Fires every pending timer without moving the clock, so manpower regen can't hide a refund.
  const runAllTimers = async (): Promise<void> => {
    for (const task of timers.splice(0)) task.callback();
    await flush();
  };
  return { events, submit, build, site, player, runAllTimers };
};

describe("Build AFC on FRONTIER land", () => {
  // Owner request 2026-12-15: a second AFC no longer waits for its landing tile to be garrisoned.
  it("lands at once on owned FRONTIER and settles the tile", async () => {
    const f = fixture();
    await f.build();
    expect(f.events.some((e) => e.eventType === "COMMAND_REJECTED")).toBe(false);
    expect(f.site()).toMatchObject({ ownerId: "p", ownershipState: "SETTLED" });
    expect(f.site()?.afcJson).toContain('"status":"active"');
  });

  it("hands back a garrison that was running on the tile when the AFC landed", async () => {
    const f = fixture();
    const before = f.player();
    await f.submit("SETTLE", "settle-site");
    expect(f.events.filter((e) => e.eventType === "COMMAND_REJECTED")).toEqual([]);
    const garrisoning = f.player();
    expect(garrisoning.points).toBe(before.points - SETTLE_COST);
    await f.build();
    const built = f.player();
    expect(f.site()?.afcJson).toContain('"status":"active"');
    await f.runAllTimers();
    expect(f.player().points).toBe(built.points + SETTLE_COST);
    expect(f.player().manpower).toBe(built.manpower + (before.manpower - garrisoning.manpower));
  });

  it("still refuses FRONTIER inside a capture hold", async () => {
    const f = fixture({ captureHoldUntil: 1_000_000 });
    await f.build();
    expect(f.events.some((e) => e.eventType === "COMMAND_REJECTED" && e.commandId === "build-afc")).toBe(true);
    expect(f.site()?.afcJson).toBeUndefined();
  });

  // Owner request 2026-12-19: forts coexist with AFCs, so a Palisade on the site stays and the AFC lands.
  it("lands on a tile holding your own Palisade and keeps the Palisade", async () => {
    const f = fixture({ ownershipState: "SETTLED", fort: { ownerId: "p", status: "active", variant: "PALISADE" } });
    await f.build();
    expect(f.events.filter((e) => e.eventType === "COMMAND_REJECTED")).toEqual([]);
    expect(f.site()?.afcJson).toContain('"status":"active"');
    expect(f.site()?.fortJson).toContain('"variant":"PALISADE"');
  });
});
