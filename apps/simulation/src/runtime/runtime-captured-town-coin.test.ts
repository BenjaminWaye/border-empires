import { describe, expect, it } from "vitest";
import { NEW_PLAYER_AUTO_SETTLE_PREFS } from "@border-empires/shared";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "./runtime.js";
import { buildPlayer, collectEvents } from "./runtime.test-helpers.js";

// First-15 playtests round 3 (pt-citybuilder) and round 4 (pt-achiever): a captured Trade Town, garrisoned and fed,
// read "Coin +0/day" for the whole session though its capture card promised +10 to +16/day. World gen stores towns
// without supportCurrent/supportMax (season-seed-world-town.ts), and the wire refresh of a town's coin skipped any
// town without them. A town that went short of FOOD had its coin zeroed by the fed self-heal; once fed again it was
// sent as fed with that stale 0, and nothing re-derived it. The server still paid the town; only the wire was wrong.
let clientSeq = 0;
const command = (commandId: string, type: CommandEnvelope["type"], payload: unknown): CommandEnvelope => ({
  commandId, sessionId: "session-1", playerId: "player-1", clientSeq: ++clientSeq, issuedAt: 1_000, type, payloadJson: JSON.stringify(payload)
});

type TownWire = { isFed?: boolean; goldPerMinute?: number };
const TOWN = { x: 12, y: 10 };
// The neutral Trade Town exactly as world gen stores it (townStateFromDefinition): no support or coin fields.
const WORLDGEN_TRADE_TOWN = { name: "Kettlehollowburrow", type: "MARKET", populationTier: "TOWN", population: 19_732, maxPopulation: 100_000, connectedTownCount: 0, connectedTownBonus: 0 } as const;

const setup = () => {
  const tasks: Array<() => void> = [];
  let now = 1_000;
  const runtime = new SimulationRuntime({
    now: () => now,
    scheduleAfter: (_delayMs, task) => { tasks.push(task); },
    // lifetimeGarrisons: 0 = a new player's instant first garrisons, as in the first 15 minutes; auto-garrison off so
    // the second FISH stays a frontier tile until the player garrisons it.
    initialPlayers: new Map([["player-1", buildPlayer("player-1", { points: 10_000, manpower: 10_000, manpowerUpdatedAt: 1_000, lifetimeGarrisons: 0, autoSettle: { ...NEW_PLAYER_AUTO_SETTLE_PREFS, answered: true } })]]),
    seedTiles: new Map(),
    initialState: {
      tiles: [
        { x: 10, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", town: { name: "Home", type: "FARMING", populationTier: "SETTLEMENT" } },
        { x: 11, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
        { ...TOWN, terrain: "LAND", town: { ...WORLDGEN_TRADE_TOWN } },
        { x: 12, y: 11, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" },
        { x: 9, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", resource: "FISH" },
        { x: 9, y: 11, terrain: "LAND", ownerId: "player-1", ownershipState: "FRONTIER", resource: "FISH" },
        // A town makes coin once it has a working coin building.
        { x: 13, y: 10, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "MANUFACTORY", status: "active" } }
      ],
      activeLocks: []
    }
  });
  const seen = collectEvents(runtime);
  const settle = async (): Promise<void> => {
    await Promise.resolve();
    while (tasks.length) { now += 1_000; tasks.shift()?.(); await Promise.resolve(); }
  };
  return { runtime, seen, settle, now: () => now };
};

const lastTownWire = (seen: SimulationEvent[]): TownWire | undefined => {
  let last: TownWire | undefined;
  for (const event of seen) {
    if (event.eventType !== "TILE_DELTA_BATCH") continue;
    for (const delta of event.tileDeltas) {
      if (delta.x === TOWN.x && delta.y === TOWN.y && delta.townJson) last = JSON.parse(delta.townJson) as TownWire;
    }
  }
  return last;
};

const lastIncomePerMinute = (seen: SimulationEvent[]): number | undefined => {
  let income: number | undefined;
  for (const event of seen) {
    if (event.eventType !== "PLAYER_MESSAGE" || event.messageType !== "PLAYER_UPDATE") continue;
    const payload = JSON.parse(event.payloadJson) as { incomePerMinute?: number };
    if (typeof payload.incomePerMinute === "number") income = payload.incomePerMinute;
  }
  return income;
};

describe("a captured Trade Town, garrisoned and fed, earns and shows its Coin", () => {
  it("sends the town's real coin rate once it is fed again after going short of FOOD", async () => {
    const { runtime, seen, settle, now } = setup();
    // Capture: expand onto the town, then garrison it (Garrison now).
    runtime.submitCommand(command("expand-town", "EXPAND", { fromX: 11, fromY: 10, toX: TOWN.x, toY: TOWN.y }));
    await settle();
    runtime.submitCommand(command("garrison-town", "SETTLE", TOWN));
    await settle();
    expect(runtime.exportState().tiles.find((tile) => tile.x === TOWN.x && tile.y === TOWN.y)?.ownershipState).toBe("SETTLED");

    // One FISH (2 FOOD) for a TOWN that needs 4: the growth tick's self-heal marks it unfed and zeroes its coin.
    runtime.tickPopulationGrowth(now());
    expect(lastTownWire(seen)).toEqual(expect.objectContaining({ isFed: false, goldPerMinute: 0 }));

    // Feed it and its Manufactory: garrison the other two FISH.
    for (const y of [10, 11]) {
      runtime.submitCommand(command(`feed-town-${y}`, "SETTLE", { x: 9, y }));
      await settle();
    }
    runtime.tickPopulationGrowth(now());
    const town = lastTownWire(seen);
    expect(town?.isFed).toBe(true);
    expect(town?.goldPerMinute ?? 0).toBeGreaterThan(0);

    // The player's income includes it (the server pays the town; this guards the display against a paying server).
    runtime.applyPassiveIncome(now(), Number.MAX_SAFE_INTEGER);
    runtime.applyPassiveIncome(now() + 60_000, Number.MAX_SAFE_INTEGER);
    const income = lastIncomePerMinute(seen) ?? 0;
    expect(income).toBeGreaterThan(0);
    expect(income).toBeGreaterThanOrEqual(town?.goldPerMinute ?? Number.POSITIVE_INFINITY);
  });
});
