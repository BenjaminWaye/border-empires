import { describe, expect, it } from "vitest";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { DomainTileState } from "@border-empires/game-domain";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents } from "../runtime/runtime.test-helpers.js";

const flush = async (): Promise<void> => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/** House "p" owns 10..18 SETTLED with an AFC at (10,10); (15,15) is FRONTIER, optionally in a capture hold. */
const fixture = (frontier: Partial<DomainTileState> = {}) => {
  const now = 1_000;
  const tiles: DomainTileState[] = [];
  for (let x = 5; x <= 25; x++) for (let y = 5; y <= 25; y++) {
    tiles.push({ x, y, terrain: "LAND", ...(x >= 10 && x <= 18 && y >= 10 && y <= 18 ? { ownerId: "p", ownershipState: "SETTLED" as const } : {}) });
  }
  tiles.find((t) => t.x === 10 && t.y === 10)!.afc = { ownerId: "p", status: "active", activatedAt: 0 };
  Object.assign(tiles.find((t) => t.x === 15 && t.y === 15)!, { ownershipState: "FRONTIER", ...frontier });
  const runtime = new SimulationRuntime({
    now: () => now,
    scheduleAfter: (delay, callback) => { if (delay === 0) callback(); },
    initialPlayers: new Map([["p", buildPlayer("p", { points: 100_000, manpower: 1000, landingReserveGranted: true })]]),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  const events = collectEvents(runtime);
  const build = async (): Promise<void> => {
    runtime.submitCommand({ type: "BUILD_AFC" as CommandEnvelope["type"], commandId: "build-afc", playerId: "p", sessionId: "s", clientSeq: 1, issuedAt: now, payloadJson: JSON.stringify({ x: 15, y: 15 }) });
    await flush();
  };
  const site = () => runtime.exportState().tiles.find((t) => t.x === 15 && t.y === 15);
  return { now, events, build, site };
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

  it("still refuses FRONTIER inside a capture hold", async () => {
    const f = fixture({ captureHoldUntil: 1_000_000 });
    await f.build();
    expect(f.events.some((e) => e.eventType === "COMMAND_REJECTED" && e.commandId === "build-afc")).toBe(true);
    expect(f.site()?.afcJson).toBeUndefined();
  });
});
