import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { applySimulationEventsToRecoveredState } from "../event-recovery/event-recovery.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { repairPlayerInfrastructure } from "../simulation-service/repair-player-infrastructure.js";

const AI = new Map([["ai-1", { id: "ai-1", isAi: true }]]);
const seededTown = { name: "Rivethaven Foundry", type: "FARMING", populationTier: "SETTLEMENT", population: 800, maxPopulation: 10_000_000 } as DomainTileState["town"];

const seededRuntime = (player: Partial<DomainPlayer> = {}, extraTiles: DomainTileState[] = [], at = { x: 15, y: 15 }): SimulationRuntime => {
  const own: DomainTileState = { ...at, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", ...(seededTown ? { town: seededTown } : {}) };
  const placed = [own, ...extraTiles];
  const taken = new Set(placed.map((tile) => `${tile.x},${tile.y}`));
  const tiles: DomainTileState[] = [...placed];
  for (let x = 0; x < 40; x++) for (let y = 0; y < 40; y++) if (!taken.has(`${x},${y}`)) tiles.push({ x, y, terrain: "LAND" });
  return new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["ai-1", {
      id: "ai-1", isAi: true, points: 10, manpower: 150, techIds: new Set<string>(), domainIds: new Set<string>(),
      mods: { attack: 1, defense: 1, income: 1, vision: 1 }, techRootId: "rewrite-local", allies: new Set<string>(), ...player
    } as DomainPlayer]]),
    initialState: { tiles, activeLocks: [] }
  });
};
const afcTiles = (runtime: SimulationRuntime) => runtime.exportState().tiles.filter((tile) => tile.ownerId === "ai-1" && tile.afcJson);

describe("AI House founding", () => {
  it("opens the contest on an AFC in place of the seeded settlement, at no cost", () => {
    const runtime = seededRuntime();
    repairPlayerInfrastructure(runtime, AI);
    expect(afcTiles(runtime)).toMatchObject([{ x: 15, y: 15, ownershipState: "SETTLED" }]);
    expect(afcTiles(runtime)[0]?.townJson).toBeFalsy();
    const player = runtime.exportState().players.find((entry) => entry.id === "ai-1");
    expect(player?.points).toBe(10);
    expect(player?.afcRecovery?.pending).toBeUndefined();
  });

  it("lands only once", () => {
    const runtime = seededRuntime();
    repairPlayerInfrastructure(runtime, AI);
    repairPlayerInfrastructure(runtime, AI);
    expect(afcTiles(runtime)).toHaveLength(1);
  });

  it("gives no free AFC to a House that lost its own", () => {
    const runtime = seededRuntime({ afcRecovery: { globalLosses: 1, requiredSince: 500 } });
    repairPlayerInfrastructure(runtime, AI);
    expect(afcTiles(runtime)).toHaveLength(0);
  });

  it("gives no free AFC to a House that has already grown", () => {
    const runtime = seededRuntime({}, [{ x: 16, y: 15, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" }]);
    repairPlayerInfrastructure(runtime, AI);
    expect(afcTiles(runtime)).toHaveLength(0);
  });

  it("claims the same land around its base as a player who lands on the same ground", () => {
    const human = new SimulationRuntime({ now: () => 1_000, initialState: { tiles: Array.from({ length: 1_600 }, (_, i): DomainTileState => ({ x: i % 40, y: Math.floor(i / 40), terrain: "LAND" })), activeLocks: [] } });
    human.ensurePlayerHasSpawnTerritory("human");
    const landed = human.exportState().tiles.find((tile) => tile.afcJson)!;
    const ai = seededRuntime({}, [], { x: landed.x, y: landed.y });
    repairPlayerInfrastructure(ai, AI);
    const land = (runtime: SimulationRuntime, id: string) => runtime.exportState().tiles.filter((tile) => tile.ownerId === id).map((tile) => `${tile.x},${tile.y} ${tile.ownershipState}`).sort();
    expect(land(human, "human").length).toBeGreaterThan(9);
    expect(land(ai, "ai-1")).toEqual(land(human, "human"));
  });

  it("comes back from saved events with the AFC and without the settlement", () => {
    const runtime = seededRuntime();
    const before = runtime.exportState();
    const events: SimulationEvent[] = [];
    runtime.onEvent((event) => events.push(event));
    repairPlayerInfrastructure(runtime, AI);
    const saved = JSON.parse(JSON.stringify(events)) as SimulationEvent[]; // the event store keeps JSON, which drops undefined
    const tile = applySimulationEventsToRecoveredState(before, saved).tiles.find((entry) => entry.x === 15 && entry.y === 15);
    expect(tile?.afc).toMatchObject({ ownerId: "ai-1", status: "active" });
    expect(tile?.town).toBeUndefined();
  });

  it("does not land on blocked ground", () => {
    const runtime = seededRuntime({}, [{ x: 16, y: 15, terrain: "SEA" }]);
    repairPlayerInfrastructure(runtime, AI);
    expect(afcTiles(runtime)).toHaveLength(0);
  });
});
