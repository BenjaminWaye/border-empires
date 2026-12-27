import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { DEFAULT_AUTO_SETTLE_PREFS, MANPOWER_REFILL_WINDOW_MS, SCOUT_DRONE_MAX_CHARGES } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";
import { AI_SCOUT_START_DELAY_MS, AI_SCOUT_STOPS } from "./ai-scout-flights.js";

// Owner decision 2026-12-27: a House that sees you first sends its envoy. Fast playtest of the same day: in the saved
// worlds no AI House had ever seen a player's land, because an AI sees one tile past its border and flew no drones.
const START = 1_000_000;
const house = (id: string, isAi: boolean, allies: string[] = []) => ({
  id, isAi, points: 1_000, manpower: 1_000, techIds: new Set<string>(), domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 }, techRootId: "rewrite-local", allies: new Set(allies), autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }
});

/** ai-1 holds x 40..44 (AFC at 42,40); `me` holds a ring of land around it, 25 tiles out, that ai-1 can't see. */
const world = (): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let y = 0; y <= 80; y += 1) {
    for (let x = 0; x <= 84; x += 1) {
      const ai = y === 40 && x >= 40 && x <= 44;
      const distance = Math.round(Math.hypot(x - 42, y - 40));
      const mine = distance === 25 || distance === 26;
      tiles.push({
        x, y, terrain: "LAND",
        ...(ai ? { ownerId: "ai-1", ownershipState: "SETTLED" as const } : mine ? { ownerId: "me", ownershipState: "SETTLED" as const } : {}),
        ...(x === 42 && y === 40 ? { afc: { ownerId: "ai-1", status: "active" as const } } : {})
      });
    }
  }
  return tiles;
};

const setup = (allies: string[] = []) => {
  const clock = { now: START };
  const events: SimulationEvent[] = [];
  const runtime = new SimulationRuntime({
    now: () => clock.now,
    initialPlayers: new Map([["ai-1", house("ai-1", true, allies.includes("ai-1") ? ["me"] : [])], ["me", house("me", false, allies)]]),
    initialState: { tiles: world(), activeLocks: [] },
    isPlayerSubscribed: (id) => id === "me"
  });
  runtime.onEvent((event) => events.push(event));
  const tickTo = (ms: number, step = 3_000): void => {
    while (clock.now < ms) {
      clock.now = Math.min(ms, clock.now + step);
      runtime.tickTemporaryReveals(clock.now);
    }
  };
  const player = (id: string) => runtime.exportState().players.find((entry) => entry.id === id)!;
  const sawMe = () => events.flatMap((event) => (event.eventType === "PLAYER_MESSAGE" && event.messageType === "HOUSES_SAW_YOU" ? [JSON.parse(event.payloadJson) as Record<string, unknown>] : []));
  const flights = () => events.filter((event) => event.eventType === "COMMAND_RESOLVED" && event.commandId.startsWith("ai-scout:")).length;
  return { clock, events, runtime, tickTo, player, sawMe, flights };
};

describe("a House that sees a player first", () => {
  it("an AI House's own drone finds the player, who is told which House and never where", () => {
    const { runtime, tickTo, player, sawMe, events } = setup();
    runtime.tickTemporaryReveals(START);
    expect(player("me").seenByHouseIds).toBeUndefined();
    tickTo(START + AI_SCOUT_START_DELAY_MS + 5 * 60_000);
    expect(player("me").seenByHouseIds).toEqual(["ai-1"]);
    expect(sawMe()).toEqual([{ type: "HOUSES_SAW_YOU", houseIds: ["ai-1"] }]);
    expect(player("ai-1").scoutChargeSpends?.length).toBe(AI_SCOUT_STOPS);
    // Nobody watches an AI House's drone: its steps write nothing to the event store.
    expect(events.filter((event) => event.commandId.startsWith("scout-drone-vision:"))).toEqual([]);
    expect(events.some((event) => event.eventType === "COMMAND_REJECTED")).toBe(false);
  });

  it("says it again on a live subscribe, for a House that came by while the player was away", () => {
    const { runtime, tickTo, sawMe } = setup();
    tickTo(START + AI_SCOUT_START_DELAY_MS + 5 * 60_000);
    runtime.resendScoutDroneForPlayer("me");
    expect(sawMe()).toHaveLength(2);
    runtime.resendScoutDroneForPlayer("ai-1");
    expect(sawMe()).toHaveLength(2);
  });

  it("an ally's sight counts for nothing", () => {
    const { tickTo, player } = setup(["ai-1"]);
    tickTo(START + AI_SCOUT_START_DELAY_MS + 5 * 60_000);
    expect(player("me").seenByHouseIds).toBeUndefined();
  });

  it("flies once per turn, within its charges", () => {
    const { runtime, clock, tickTo, player, flights } = setup();
    tickTo(START + AI_SCOUT_START_DELAY_MS + 5 * 60_000);
    const first = flights();
    expect(first).toBe(1);
    for (let turn = 0; turn < 3; turn += 1) {
      clock.now += MANPOWER_REFILL_WINDOW_MS;
      runtime.tickTemporaryReveals(clock.now);
      tickTo(clock.now + 6 * 60_000);
    }
    expect(flights()).toBeLessThanOrEqual(4);
    expect(flights()).toBeGreaterThanOrEqual(3);
    expect(player("ai-1").scoutChargeSpends?.length ?? 0).toBeLessThanOrEqual(SCOUT_DRONE_MAX_CHARGES);
  });

  it("is saved in the export and the snapshot", () => {
    const runtime = new SimulationRuntime({
      now: () => START,
      seedTiles: new Map(),
      initialState: { tiles: [], activeLocks: [], players: [{ id: "me", isAi: false, points: 0, manpower: 100, techIds: [], domainIds: [], allies: [], autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, seenByHouseIds: ["ai-1"] }] }
    });
    expect(runtime.exportState().players.find((entry) => entry.id === "me")?.seenByHouseIds).toEqual(["ai-1"]);
    expect(JSON.stringify(runtime.exportSnapshotSections())).toContain('"seenByHouseIds":["ai-1"]');
  });
});
