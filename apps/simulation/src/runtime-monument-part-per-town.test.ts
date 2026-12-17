import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";
import { handleBuildStructureCommand, type RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";

// Regression: a player built two different Sovereign Siege Engine parts in
// one Monumental City. The client menu gated "one Great Project part per
// city", but the server never did. Minimal context stub, same pattern as
// runtime-monument-uniqueness.test.ts.
const TOWN = { x: 5, y: 5 };
const SUPPORT_A = { x: 6, y: 5 };
const SUPPORT_B = { x: 4, y: 5 };

function setup(existingPartType: string | undefined) {
  const player: DomainPlayer = {
    id: "player-2", isAi: false, points: 0, manpower: 50_000, techIds: new Set(), allies: new Set(),
    strategicResources: { CRYSTAL: 500 }
  } as DomainPlayer;
  const tiles = new Map<string, DomainTileState>();
  const put = (tile: DomainTileState) => tiles.set(simulationTileKey(tile.x, tile.y), tile);
  put({ ...TOWN, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "METROPOLIS" } as DomainTileState["town"] });
  put({
    ...SUPPORT_A, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED",
    ...(existingPartType ? { economicStructure: { ownerId: "player-2", type: existingPartType, status: "active" } } : {})
  } as DomainTileState);
  put({ ...SUPPORT_B, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" });
  const townKey = simulationTileKey(TOWN.x, TOWN.y);
  const events: SimulationEvent[] = [];
  const context = {
    players: new Map([[player.id, player]]),
    tiles,
    musterTilesByOwner: new Map(),
    locksByTile: new CombatLockIndex(),
    locksByCommandId: new Map(),
    now: () => 1_000,
    emitEvent: (event: SimulationEvent) => events.push(event),
    emitPlayerStateUpdate: () => {},
    scheduleAfter: () => {},
    applyManpowerRegen: () => {},
    playerManpowerCap: () => 100_000,
    rejectIfNoDevelopmentSlot: () => false,
    strategicResourceAmount: (p: DomainPlayer, r: string) => (p.strategicResources as Record<string, number> | undefined)?.[r] ?? 0,
    spendStrategicResource: () => true,
    ownedStructureCountForPlayer: () => 0,
    resourceSlotSupplyForPlayer: () => ({ FOOD: 99, TITANIUM: 99, CRYSTAL: 99, UMBRITE: 99 }),
    resourceSlotDemandForPlayer: () => ({ FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }),
    supportedTownKeysForTile: (_p: string, x: number, y: number) => (x === SUPPORT_B.x && y === SUPPORT_B.y ? [townKey] : []),
    supportedDockKeysForTile: () => [],
    economicStructureForSupportedTown: (_p: string, key: string, type: string) => {
      const support = tiles.get(simulationTileKey(SUPPORT_A.x, SUPPORT_A.y));
      return key === townKey && support?.economicStructure?.type === type ? support : undefined;
    },
    firstAvailableTownSupportTile: () => tiles.get(simulationTileKey(SUPPORT_B.x, SUPPORT_B.y)),
    assignedTownKeyForSupportTile: () => townKey,
    neuralWorksAlreadyInNetwork: () => false,
    reserveLatticeAlreadyInNetwork: () => false,
    replaceTileState: (key: string, next: DomainTileState) => tiles.set(key, next),
    tileDeltaFromState: (t: DomainTileState) => ({ x: t.x, y: t.y }),
    completeStructureBuild: () => {},
    completeStructureRemoval: () => {},
    flushReachUpdates: () => {},
    appendPlayerEventLogEntry: () => {}
  } as unknown as RuntimeStructureCommandContext;
  return { context, tiles, events };
}

const buildCommand = (x: number, y: number, structureType: string): CommandEnvelope =>
  ({ commandId: "cmd-1", playerId: "player-2", type: "BUILD_STRUCTURE", payloadJson: JSON.stringify({ x, y, structureType }) }) as CommandEnvelope;

describe("one Great Project part per city", () => {
  it("rejects a second, different monument part in a city that already has one (clicked on the town)", () => {
    const { context, tiles, events } = setup("SOVEREIGN_SIEGE_ENGINE_PART_1");

    handleBuildStructureCommand(context, buildCommand(TOWN.x, TOWN.y, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    const rejection = events.find((e) => e.eventType === "COMMAND_REJECTED") as { code?: string; message?: string } | undefined;
    expect(rejection?.code).toBe("BUILD_INVALID");
    expect(rejection?.message).toMatch(/one Great Project part per city/);
    expect(tiles.get(simulationTileKey(SUPPORT_B.x, SUPPORT_B.y))?.economicStructure).toBeUndefined();
  });

  it("rejects it when targeting the city's support tile directly too", () => {
    const { context, events } = setup("IMPERIAL_EXCHANGE_PART_3");

    handleBuildStructureCommand(context, buildCommand(SUPPORT_B.x, SUPPORT_B.y, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(events.find((e) => e.eventType === "COMMAND_REJECTED")).toMatchObject({ code: "BUILD_INVALID" });
  });

  it("still allows the first monument part in a city", () => {
    const { context, tiles, events } = setup(undefined);

    handleBuildStructureCommand(context, buildCommand(TOWN.x, TOWN.y, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(events.find((e) => e.eventType === "COMMAND_REJECTED")).toBeUndefined();
    expect(tiles.get(simulationTileKey(SUPPORT_B.x, SUPPORT_B.y))?.economicStructure?.status).toBe("under_construction");
  });
});
