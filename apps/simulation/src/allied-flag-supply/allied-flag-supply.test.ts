import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { COMBAT_LOCK_MS } from "@border-empires/shared";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { makePlayer } from "../runtime-muster-tick/muster-march-test-support.js";

// Owner decision 2026-12-08: a flag on an ally's land is for fighting at the
// edge of the ally's territory, so it launches attacks and claims, and the
// frontier taken next to it is supplied through it while the alliance holds.
const BASE = 60;
type TileInit = { x: number; y: number; terrain: "LAND"; ownerId?: string; ownershipState?: "FRONTIER" | "SETTLED"; muster?: Record<string, unknown> };
const tileAt = (x: number, y: number, ownerId?: string, ownershipState: "FRONTIER" | "SETTLED" = "SETTLED", muster?: Record<string, unknown>): TileInit => ({
  x: x + BASE, y: y + BASE, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState } : {}), ...(muster ? { muster } : {})
});
const flag = { ownerId: "player-1", amount: 500, mode: "HOLD", updatedAt: 1_000, setAt: 1_000 };

// `hostTruce`: the host (player-2) is at truce with the enemy (player-3).
const buildRuntime = (tiles: TileInit[], hostTruce = false) =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", { ...makePlayer("player-1"), manpower: 1_000, allies: new Set(["player-2"]) }],
      ["player-2", { ...makePlayer("player-2"), manpower: 1_000, allies: new Set(["player-1"]), truces: new Set(hostTruce ? ["player-3"] : []) }],
      ["player-3", { ...makePlayer("player-3"), truces: new Set(hostTruce ? ["player-2"] : []) }]
    ]),
    initialState: { tiles, activeLocks: [] }
  });

let seq = 0;
const submit = async (runtime: SimulationRuntime, playerId: string, type: string, payload: Record<string, unknown>): Promise<SimulationEvent[]> => {
  const seen: SimulationEvent[] = [];
  runtime.onEvent((event) => seen.push(event));
  seq += 1;
  runtime.submitCommand({ commandId: `supply-${seq}`, sessionId: `s-${playerId}`, playerId, clientSeq: seq, issuedAt: 1_000, type: type as never, payloadJson: JSON.stringify(payload) });
  await Promise.resolve();
  return seen.filter((event) => "commandId" in event && event.commandId === `supply-${seq}`);
};
const at = (x: number, y: number) => ({ x: x + BASE, y: y + BASE });
const rejection = (events: SimulationEvent[]) => events.find((event) => event.eventType === "COMMAND_REJECTED");
const accepted = (events: SimulationEvent[]) =>
  events.find((event): event is Extract<SimulationEvent, { eventType: "COMMAND_ACCEPTED" }> => event.eventType === "COMMAND_ACCEPTED");
const tileOf = (runtime: SimulationRuntime, x: number, y: number) =>
  runtime.exportState().tiles.find((entry) => entry.x === x + BASE && entry.y === y + BASE);

describe("muster flags on allied ground launch and supply", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("launches an ATTACK from the flag's own tile when none of the player's land touches the target", async () => {
    // Own (0,0) | ally (1,0) with our flag | enemy (2,0): only the flag tile touches the enemy.
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-3")]);
    const events = await submit(runtime, "player-1", "ATTACK", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y });
    expect(rejection(events)).toBeUndefined();
    expect(accepted(events)).toMatchObject({ actionType: "ATTACK", originX: at(1, 0).x, targetX: at(2, 0).x });
  });

  it("a lost attack from the ally's tile hands the defender that tile and the flag on it", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999999); // the roll is made at launch
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-3"), tileAt(3, 0, "player-3"), tileAt(9, 9, "player-2")]);
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    expect(rejection(await submit(runtime, "player-1", "ATTACK", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y }))).toBeUndefined();
    vi.advanceTimersByTime(COMBAT_LOCK_MS * 2 + 100);
    const resolved = seen.find((event): event is Extract<SimulationEvent, { eventType: "COMBAT_RESOLVED" }> => event.eventType === "COMBAT_RESOLVED");
    expect(resolved?.attackerWon).toBe(false);
    expect(resolved?.combatResult?.changes).toEqual([expect.objectContaining({ x: at(1, 0).x, y: at(1, 0).y, ownerId: "player-3" })]);
    expect(tileOf(runtime, 1, 0)?.ownerId).toBe("player-3");
    expect(tileOf(runtime, 1, 0)?.musterJson).toBeFalsy();
  });

  it("refuses an attack from the ally's tile on a House the ally is at truce with", async () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-3")], true);
    const events = await submit(runtime, "player-1", "ATTACK", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y });
    expect(rejection(events)).toMatchObject({ code: "HOST_TREATY" });
  });

  it("ADVANCE does not fire from the ally's tile at a House the ally is at truce with", () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", { ...flag, mode: "ADVANCE" }), tileAt(2, 0, "player-3")], true);
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    runtime.tickMuster(1_000);
    expect(accepted(seen)).toBeUndefined();
    expect(seen.some((event) => event.eventType === "COMMAND_REJECTED")).toBe(false);
  });

  it("can't be sent home by either side while an attack launched from it is in flight", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.999999);
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-3"), tileAt(3, 0, "player-3"), tileAt(9, 9, "player-2")]);
    expect(rejection(await submit(runtime, "player-1", "ATTACK", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y }))).toBeUndefined();
    expect(rejection(await submit(runtime, "player-1", "CLEAR_MUSTER", at(1, 0)))).toMatchObject({ code: "MUSTER_IN_FIGHT" });
    expect(rejection(await submit(runtime, "player-2", "CLEAR_MUSTER", at(1, 0)))).toMatchObject({ code: "MUSTER_IN_FIGHT" });
    vi.advanceTimersByTime(COMBAT_LOCK_MS * 2 + 100);
    expect(tileOf(runtime, 1, 0)?.ownerId).toBe("player-3");
  });

  it("falls back to the player's own land when the submitted flag tile may not attack the host's truce partner", async () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-2"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-3"), tileAt(2, 1, "player-1"), tileAt(3, 1, "player-1")], true);
    const events = await submit(runtime, "player-1", "ATTACK", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y });
    expect(rejection(events)).toBeUndefined();
    expect(accepted(events)).toMatchObject({ originX: at(2, 1).x, originY: at(2, 1).y });
  });

  it("uses a submitted flag origin as sent even when the player's own land also touches the target", async () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(1, 1)]);
    const events = await submit(runtime, "player-1", "EXPAND", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(1, 1).x, toY: at(1, 1).y });
    expect(accepted(events)).toMatchObject({ originX: at(1, 0).x, originY: at(1, 0).y });
  });

  it("hands the frontier the flag supplied to whoever captures the flag's tile", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    const enemyFlag = { ...flag, ownerId: "player-3" };
    // Own (0,0) | ally (1,0) with our flag | our frontier (2,0); the enemy at (1,1) takes the ally's tile.
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-1", "FRONTIER"), tileAt(1, 1, "player-3", "SETTLED", enemyFlag), tileAt(9, 9, "player-2")]);
    expect(rejection(await submit(runtime, "player-3", "ATTACK", { fromX: at(1, 1).x, fromY: at(1, 1).y, toX: at(1, 0).x, toY: at(1, 0).y }))).toBeUndefined();
    vi.advanceTimersByTime(COMBAT_LOCK_MS * 2 + 100);
    expect(tileOf(runtime, 1, 0)?.ownerId).toBe("player-3");
    expect(tileOf(runtime, 2, 0)?.ownerId).toBe("player-3");
  });

  it("does not let frontier the flag supplies keep the flag connected once its link to settled land is cut", async () => {
    // Own settled (0,0) | ally (1,0), (2,0) with our flag | our frontier (3,0), fed only by the flag.
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2"), tileAt(2, 0, "player-2", "SETTLED", flag), tileAt(3, 0, "player-1", "FRONTIER"), tileAt(9, 9, "player-1")]);
    expect(rejection(await submit(runtime, "player-1", "UNCAPTURE_TILE", at(0, 0)))).toBeUndefined();
    runtime.tickMuster(1_000);
    expect(tileOf(runtime, 2, 0)?.musterJson).toBeFalsy();
    expect(tileOf(runtime, 3, 0)?.ownerId).toBeUndefined();
  });

  it("launches an EXPAND onto neutral land from the flag's own tile", async () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0)]);
    const events = await submit(runtime, "player-1", "EXPAND", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y });
    expect(rejection(events)).toBeUndefined();
    expect(accepted(events)).toMatchObject({ actionType: "EXPAND", originX: at(1, 0).x });
  });

  it("does not launch from an ally's tile without the player's flag", async () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", { ...flag, ownerId: "player-2" }), tileAt(2, 0)]);
    const events = await submit(runtime, "player-1", "EXPAND", { fromX: at(1, 0).x, fromY: at(1, 0).y, toX: at(2, 0).x, toY: at(2, 0).y });
    expect(rejection(events)).toMatchObject({ code: "NOT_OWNER" });
  });

  it("ADVANCE fires from the flag's own tile when it is the only tile touching the enemy", () => {
    const runtime = buildRuntime([tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", { ...flag, mode: "ADVANCE" }), tileAt(2, 0, "player-3")]);
    const seen: SimulationEvent[] = [];
    runtime.onEvent((event) => seen.push(event));
    runtime.tickMuster(1_000);
    expect(accepted(seen)).toMatchObject({ actionType: "ATTACK", originX: at(1, 0).x, targetX: at(2, 0).x });
  });

  // Own (0,0) | ally (1,0) with our flag | our frontier (2,0) and (3,0): (2,0) reaches no land of ours but the flag.
  const suppliedLayout = () => [
    tileAt(0, 0, "player-1"), tileAt(1, 0, "player-2", "SETTLED", flag), tileAt(2, 0, "player-1", "FRONTIER"), tileAt(3, 0, "player-1", "FRONTIER")
  ];

  it("keeps frontier next to the flag supplied when encirclement re-checks it", async () => {
    const runtime = buildRuntime(suppliedLayout());
    expect(rejection(await submit(runtime, "player-1", "UNCAPTURE_TILE", at(3, 0)))).toBeUndefined();
    expect(tileOf(runtime, 2, 0)?.ownerId).toBe("player-1");
  });

  it("cuts that frontier off as soon as the flag is sent home", async () => {
    const runtime = buildRuntime(suppliedLayout());
    expect(rejection(await submit(runtime, "player-1", "CLEAR_MUSTER", at(1, 0)))).toBeUndefined();
    expect(tileOf(runtime, 2, 0)?.ownerId).toBeUndefined();
    expect(tileOf(runtime, 3, 0)?.ownerId).toBeUndefined();
  });

  it("sends the flag home and cuts the frontier off as soon as the alliance ends", async () => {
    const runtime = buildRuntime(suppliedLayout());
    await submit(runtime, "player-1", "SYNC_ALLIANCE", { targetPlayerId: "player-2", allied: false });
    expect(tileOf(runtime, 1, 0)?.musterJson).toBeFalsy();
    expect(tileOf(runtime, 2, 0)?.ownerId).toBeUndefined();
  });
});
