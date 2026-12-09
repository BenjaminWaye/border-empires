import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { makePlayer } from "../runtime-muster-tick/muster-march-test-support.js";

// Owner decision 2026-12-07: a player can raise a muster flag on an ally's
// land as long as that land is connected to their own.
const BASE = 60;
type TileInit = { x: number; y: number; terrain: "LAND" | "SEA"; ownerId?: string; ownershipState?: "FRONTIER" | "SETTLED"; muster?: Record<string, unknown> };
const land = (x: number, y: number, ownerId?: string, muster?: Record<string, unknown>): TileInit => ({
  x: x + BASE, y: y + BASE, terrain: "LAND", ownershipState: "SETTLED", ...(ownerId ? { ownerId } : {}), ...(muster ? { muster } : {})
});
const sea = (x: number, y: number): TileInit => ({ x: x + BASE, y: y + BASE, terrain: "SEA" });

const buildRuntime = (tiles: TileInit[], allied = true) =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", { ...makePlayer("player-1"), manpower: 1_000, allies: new Set(allied ? ["player-2"] : []), mods: { attack: 1, defense: 1, income: 1, vision: 4 } }],
      ["player-2", { ...makePlayer("player-2"), manpower: 1_000, allies: new Set(allied ? ["player-1"] : []) }],
      ["player-3", makePlayer("player-3")]
    ]),
    initialState: { tiles, activeLocks: [] }
  });

let seq = 0;
const submit = async (runtime: SimulationRuntime, playerId: string, type: string, payload: Record<string, unknown>): Promise<SimulationEvent[]> => {
  const seen: SimulationEvent[] = [];
  runtime.onEvent((event) => seen.push(event));
  seq += 1;
  runtime.submitCommand({ commandId: `cmd-${seq}`, sessionId: `s-${playerId}`, playerId, clientSeq: seq, issuedAt: 1_000, type: type as never, payloadJson: JSON.stringify(payload) });
  await Promise.resolve();
  return seen.filter((event) => "commandId" in event && event.commandId === `cmd-${seq}`);
};
const rejection = (events: SimulationEvent[]) => events.find((event) => event.eventType === "COMMAND_REJECTED");
const musterAt = (runtime: SimulationRuntime, x: number, y: number) => {
  const tile = runtime.exportState().tiles.find((entry) => entry.x === x + BASE && entry.y === y + BASE);
  return tile?.musterJson ? JSON.parse(tile.musterJson) : undefined;
};
const setMuster = (runtime: SimulationRuntime, playerId: string, x: number, y: number) =>
  submit(runtime, playerId, "SET_MUSTER", { x: x + BASE, y: y + BASE, mode: "HOLD" });

describe("muster flags on allied ground", () => {
  it("accepts a flag on an ally's tile that touches the player's own land", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2")]);
    expect(rejection(await setMuster(runtime, "player-1", 1, 0))).toBeUndefined();
    expect(musterAt(runtime, 1, 0)).toMatchObject({ ownerId: "player-1", mode: "HOLD" });
  });

  it("accepts a flag deep in allied land connected to the player's own through it", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2"), land(2, 0, "player-2"), land(3, 1, "player-2")]);
    expect(rejection(await setMuster(runtime, "player-1", 3, 1))).toBeUndefined();
    expect(musterAt(runtime, 3, 1)).toMatchObject({ ownerId: "player-1" });
  });

  it("rejects allied land cut off from the player's own", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), sea(1, 0), land(2, 0, "player-2"), land(3, 0, "player-2")]);
    expect(rejection(await setMuster(runtime, "player-1", 3, 0))).toMatchObject({ code: "MUSTER_INVALID" });
    expect(musterAt(runtime, 3, 0)).toBeUndefined();
  });

  it("rejects connected land of a player who is not an ally", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2")], false);
    expect(rejection(await setMuster(runtime, "player-1", 1, 0))).toMatchObject({ code: "MUSTER_INVALID" });
  });

  it("does not let the land's owner overwrite the ally's flag, but lets them send it home", async () => {
    const flag = { ownerId: "player-1", amount: 50, mode: "HOLD", updatedAt: 1_000, setAt: 1_000 };
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2", flag)]);
    expect(rejection(await setMuster(runtime, "player-2", 1, 0))).toMatchObject({ code: "MUSTER_INVALID" });
    expect(musterAt(runtime, 1, 0)).toMatchObject({ ownerId: "player-1", amount: 50 });
    const manpower = (id: string) => runtime.exportPlayerDebugSnapshot().find((p) => p.id === id)?.manpower;
    const [ownerBefore, hostBefore] = [manpower("player-1")!, manpower("player-2")!];
    expect(rejection(await submit(runtime, "player-2", "CLEAR_MUSTER", { x: 1 + BASE, y: BASE }))).toBeUndefined();
    expect(musterAt(runtime, 1, 0)).toBeUndefined();
    expect(manpower("player-1")).toBeGreaterThanOrEqual(ownerBefore);
    expect(manpower("player-2")).toBe(hostBefore); // the land's owner never pockets an ally's troops
  });

  it("does not let a third player clear the flag", async () => {
    const flag = { ownerId: "player-1", amount: 50, mode: "HOLD", updatedAt: 1_000, setAt: 1_000 };
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2", flag)]);
    expect(rejection(await submit(runtime, "player-3", "CLEAR_MUSTER", { x: 1 + BASE, y: BASE }))).toMatchObject({ code: "MUSTER_INVALID" });
  });

  it("clears the flag on the next sweep once the link to the player's land is cut", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2"), land(2, 0, "player-2"), land(9, 9, "player-1")]);
    await setMuster(runtime, "player-1", 2, 0);
    expect(musterAt(runtime, 2, 0)).toBeDefined();
    expect(rejection(await submit(runtime, "player-1", "UNCAPTURE_TILE", { x: BASE, y: BASE }))).toBeUndefined();
    runtime.tickMuster(1_000);
    expect(musterAt(runtime, 2, 0)).toBeUndefined();
  });

  it("lets the flag's raiser clear it from the ally's land", async () => {
    const flag = { ownerId: "player-1", amount: 50, mode: "HOLD", updatedAt: 1_000, setAt: 1_000 };
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2", flag)]);
    expect(rejection(await submit(runtime, "player-1", "CLEAR_MUSTER", { x: 1 + BASE, y: BASE }))).toBeUndefined();
    expect(musterAt(runtime, 1, 0)).toBeUndefined();
  });

  it("clears the flag on the next sweep once the alliance ends", async () => {
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2")]);
    await setMuster(runtime, "player-1", 1, 0);
    runtime.tickMuster(1_000);
    expect(musterAt(runtime, 1, 0)).toBeDefined();
    await submit(runtime, "player-1", "SYNC_ALLIANCE", { targetPlayerId: "player-2", allied: false });
    runtime.tickMuster(1_000);
    expect(musterAt(runtime, 1, 0)).toBeUndefined();
  });

  it("ADVANCE from allied ground launches its attack from the flag's tile when that touches the enemy", () => {
    // Flag on the ally's tile at (1,0); the enemy at (1,1) touches both it and our tile at (0,0).
    // Since 2026-12-08 the flag's own tile launches (allied-flag-supply/), and a launch tile sent is kept.
    const flag = { ownerId: "player-1", amount: 500, mode: "ADVANCE", updatedAt: 1_000, setAt: 1_000 };
    const runtime = buildRuntime([land(0, 0, "player-1"), land(1, 0, "player-2", flag), land(1, 1, "player-3")]);
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    runtime.tickMuster(1_000);
    const accepted = seen.filter((event): event is Extract<SimulationEvent, { eventType: "COMMAND_ACCEPTED" }> => event.eventType === "COMMAND_ACCEPTED");
    expect(accepted.map((event) => `${event.actionType}:${event.originX - BASE},${event.originY - BASE}->${event.targetX - BASE},${event.targetY - BASE}`)).toEqual(["ATTACK:1,0->1,1"]);
  });
});
