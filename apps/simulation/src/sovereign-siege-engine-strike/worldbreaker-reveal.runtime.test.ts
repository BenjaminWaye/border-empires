import { describe, expect, it } from "vitest";
import {
  SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS,
  SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS
} from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";

// Worldbreaker Shot into fog (owner ask 2026-12-18): the shooter gets a live
// look around the target from acceptance until REVEAL_TTL after impact.

type TileFixture = Record<string, unknown>;

const ownTiles: TileFixture[] = [
  { x: 0, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" } },
  { x: 1, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", economicStructure: { ownerId: "player-1", type: "AMBARIC_TRANSFORMER", status: "active" } },
  ...[3, 4, 6, 7, 8].map((x) => ({ x, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "GEMS" })),
  { x: 5, y: 0, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", resource: "FISH" }
];

// A strip of enemy land on row 50, far outside player-1's own sight.
const enemyRow: TileFixture[] = Array.from({ length: 13 }, (_, i) => ({
  x: 44 + i, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED",
  ...(i === 6 ? { town: { type: "MARKET", name: "Target", populationTier: "TOWN", population: 20_000 } } : {})
}));

const buildRuntime = (nowRef: { value: number }, extraTiles: TileFixture[] = []) => {
  const pending: Array<() => void> = [];
  const runtime = new SimulationRuntime({
    now: () => nowRef.value,
    scheduleAfter: (delayMs, task) => { if (delayMs === SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS) pending.push(task); },
    initialPlayers: new Map([
      ["player-1", buildPlayer("player-1", { points: 20_000, manpower: 10_000 })],
      ["player-2", buildPlayer("player-2", { isAi: true, manpower: 100 })],
      ["player-3", buildPlayer("player-3", { manpower: 100 })]
    ]) as never,
    initialState: { tiles: [...ownTiles, ...enemyRow, ...extraTiles] as never, activeLocks: [] }
  });
  const events: SimulationEvent[] = [];
  runtime.onEvent((event) => events.push(event));
  const visibleXs = (y = 50): Set<number> =>
    new Set(runtime.exportVisibleStateForPlayer("player-1").tiles.filter((t) => t.y === y).map((t) => t.x));
  const fire = async (commandId: string, toX: number, toY: number): Promise<void> => {
    runtime.submitCommand({
      commandId, sessionId: "session-1", playerId: "player-1", clientSeq: events.length + 1, issuedAt: nowRef.value,
      type: "SOVEREIGN_SIEGE_ENGINE_STRIKE", payloadJson: JSON.stringify({ fromX: 0, fromY: 0, toX, toY })
    });
    await Promise.resolve();
  };
  const land = (): void => { for (const task of pending.splice(0)) task(); };
  return { runtime, events, visibleXs, fire, land };
};

describe("Worldbreaker Shot reveal", () => {
  it("shows the shooter the fogged target area through impact, then fogs it again", async () => {
    const now = { value: 1_000 };
    const { runtime, events, visibleXs, fire, land } = buildRuntime(now);
    const edge = 50 + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_RADIUS;

    expect(visibleXs().has(50)).toBe(false);
    await fire("strike", 50, 50);
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "strike" }));
    // Visible while the engine charges, out to the reveal radius and no further.
    expect(visibleXs().has(50)).toBe(true);
    expect(visibleXs().has(edge)).toBe(true);
    expect(visibleXs().has(edge + 1)).toBe(false);

    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    land();
    const crater = runtime.exportVisibleStateForPlayer("player-1").tiles.find((t) => t.x === 50 && t.y === 50);
    expect(crater).toBeDefined();
    expect(crater?.townJson ?? "").toBe("");

    runtime.tickWatchtowerReveals(now.value + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS - 1);
    expect(visibleXs().has(50)).toBe(true);

    runtime.tickWatchtowerReveals(now.value + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS);
    expect(visibleXs().has(50)).toBe(false);
    expect(events.some((e) => e.eventType === "TILE_DELTA_BATCH" && e.commandId.startsWith("worldbreaker-shot-expire:"))).toBe(true);
  });

  it("refuses a target that is no longer enemy land (stale fog) or never was, revealing nothing and spending no cooldown", async () => {
    const now = { value: 1_000 };
    // (60,60) was enemy land when last seen; it is unowned now. (70,70) is the caster's own.
    const { events, visibleXs, fire } = buildRuntime(now, [
      { x: 60, y: 60, terrain: "LAND" },
      { x: 70, y: 70, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }
    ]);
    for (const [id, x, y] of [["unowned", 60, 60], ["own", 70, 70], ["unknown", 90, 90]] as const) {
      await fire(id, x, y);
      expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_REJECTED", commandId: id, message: "target is not enemy land" }));
      // Nothing new comes into view (the caster's own tile is visible anyway).
      if (id !== "own") expect(visibleXs(y).has(x)).toBe(false);
    }
    // No cooldown was spent: a real enemy target still fires.
    await fire("real", 50, 50);
    expect(events).toContainEqual(expect.objectContaining({ eventType: "COMMAND_RESOLVED", commandId: "real" }));
  });

  it("takes the look back if the shot fizzles because the engine was lost while it charged", async () => {
    const now = { value: 1_000 };
    const { runtime, visibleXs, fire, land } = buildRuntime(now);
    await fire("strike", 50, 50);
    expect(visibleXs().has(50)).toBe(true);
    // The engine is lost mid-charge.
    const tiles = (runtime as unknown as { state: { tiles: Map<string, Record<string, unknown>> } }).state.tiles;
    tiles.set("0,0", { ...tiles.get("0,0"), economicStructure: undefined });
    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    land();
    expect(visibleXs().has(50)).toBe(false);
  });

  // Owner ask 2026-12-23: firing gives the engine away to every other House.
  it("shows every other House the engine that fired until the look expires", async () => {
    const now = { value: 1_000 };
    const { runtime, events, fire, land } = buildRuntime(now);
    const seesEngine = (playerId: string): boolean =>
      runtime.exportVisibleStateForPlayer(playerId).tiles.some((t) => t.x === 0 && t.y === 0 && Boolean(t.economicStructureJson));
    const others = ["player-2", "player-3"];
    for (const id of others) expect(seesEngine(id)).toBe(false);

    await fire("strike", 50, 50);
    for (const id of others) {
      expect(seesEngine(id)).toBe(true);
      // An (empty) batch addressed to that House flushes the new tiles to it.
      expect(events).toContainEqual(expect.objectContaining({ eventType: "TILE_DELTA_BATCH", playerId: id, commandId: `worldbreaker-engine-reveal:strike:${id}` }));
    }

    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    land();
    runtime.tickWatchtowerReveals(now.value + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS - 1);
    for (const id of others) expect(seesEngine(id)).toBe(true);
    runtime.tickWatchtowerReveals(now.value + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS);
    for (const id of others) expect(seesEngine(id)).toBe(false);
    // The engine's owner still sees it.
    expect(seesEngine("player-1")).toBe(true);
  });

  // Owner ask 2026-12-23: the engine stays on every player's map in fog for the rest of the game.
  it("keeps the engine in every human player's fog memory after the look, and across a restart during it", async () => {
    const now = { value: 1_000 };
    const { runtime, fire, land } = buildRuntime(now);
    const remembersEngine = (from: SimulationRuntime): boolean =>
      from.fogMemoryFor("player-3").rememberedTiles.some((t) => t.x === 0 && t.y === 0 && (t.economicStructureJson ?? "").includes("SOVEREIGN_SIEGE_ENGINE"));
    const reboot = async (): Promise<SimulationRuntime> => {
      const sections = await runtime.exportSnapshotSectionsAsync(async () => {});
      return new SimulationRuntime({
        now: () => now.value,
        initialPlayers: new Map([
          ["player-1", buildPlayer("player-1", { points: 20_000 })],
          ["player-3", buildPlayer("player-3", { manpower: 100 })]
        ]) as never,
        initialState: sections.initialState
      });
    };
    expect(remembersEngine(runtime)).toBe(false);
    await fire("strike", 50, 50);
    // The look itself is not saved, but what it showed is.
    expect(remembersEngine(await reboot())).toBe(true);

    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    land();
    runtime.tickWatchtowerReveals(now.value + SOVEREIGN_SIEGE_ENGINE_STRIKE_REVEAL_TTL_MS);
    expect(remembersEngine(runtime)).toBe(true);
    expect(remembersEngine(await reboot())).toBe(true);
  });

  // Review of #3374: a late joiner, a crash replayed past the last checkpoint, or a restart during a later look
  // all leave a player without the memory; the engine's own saved cooldown stamp restores it.
  it("shows a fired engine to a player who never had it in memory, but not one that has not fired", async () => {
    const now = { value: 1_000 };
    const { runtime, fire, land } = buildRuntime(now);
    const bootLateJoiner = async (): Promise<SimulationRuntime> => {
      const { rememberedTiles: _lost, exploredTiles: _unexplored, players: _joinedEarlier, ...initialState } = (await runtime.exportSnapshotSectionsAsync(async () => {})).initialState;
      return new SimulationRuntime({ now: () => now.value, initialPlayers: new Map([["late", buildPlayer("late", {})]]) as never, initialState });
    };
    const engineIn = (from: SimulationRuntime): boolean => from.fogMemoryFor("late").rememberedTiles.some((t) => t.x === 0 && t.y === 0);
    expect(engineIn(await bootLateJoiner())).toBe(false);
    await fire("strike", 50, 50);
    now.value += SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS;
    land();
    const rebooted = await bootLateJoiner();
    expect(engineIn(rebooted)).toBe(true);
    // The client only paints remembered tiles on explored ground.
    expect(rebooted.fogMemoryFor("late").exploredTiles).toBeDefined();
  });
});
