import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";
import { handleBuildStructureCommand, type RuntimeStructureCommandContext } from "./runtime-structure-command-handlers.js";
import { simulationTileKey } from "./seed-state/seed-state.js";
import { CombatLockIndex } from "./combat-lock-index/combat-lock-index.js";
import {
  assignedTownKeyForSupportTile,
  economicStructureForSupportedTown,
  firstAvailableTownSupportTile,
  supportedDockKeysForTile,
  supportedTownKeysForTile
} from "./runtime-structure-support/runtime-structure-support.js";

// Regression: a player built two different Sovereign Siege Engine parts in
// one Monumental City. The client menu gated "one Great Project part per
// city", but the server never did. The town-support lookups here are the
// real ones (not stubs), so support-tile assignment between overlapping
// rings is exercised too. Context stub pattern: runtime-monument-uniqueness.test.ts.
const ME = "player-2";
const GREAT = { x: 10, y: 10 }; // Monumental City, support ring radius 2
const SMALL = { x: 13, y: 10 }; // ordinary town, ring radius 1
// (12,10) is in BOTH rings (2 from GREAT, 1 from SMALL) and is assigned to the
// nearer SMALL; (14,10) is SMALL's alone; (11,10) and (10,12) are GREAT's.
type Part = { x: number; y: number; type: string };

const land = (x: number, y: number, extra: Partial<DomainTileState> = {}): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId: ME, ownershipState: "SETTLED", ...extra }) as DomainTileState;

function setup(parts: Part[]) {
  const player = { id: ME, isAi: false, points: 0, manpower: 50_000, techIds: new Set(), allies: new Set(), strategicResources: { CRYSTAL: 500 } } as DomainPlayer;
  const tiles = new Map<string, DomainTileState>();
  for (let x = 7; x <= 16; x += 1) for (let y = 7; y <= 13; y += 1) tiles.set(simulationTileKey(x, y), land(x, y));
  tiles.set(simulationTileKey(GREAT.x, GREAT.y), land(GREAT.x, GREAT.y, { town: { type: "FARMING", populationTier: "METROPOLIS" } as DomainTileState["town"] }));
  tiles.set(simulationTileKey(SMALL.x, SMALL.y), land(SMALL.x, SMALL.y, { town: { type: "FARMING", populationTier: "TOWN" } as DomainTileState["town"] }));
  for (const part of parts) {
    tiles.set(simulationTileKey(part.x, part.y), land(part.x, part.y, { economicStructure: { ownerId: ME, type: part.type, status: "active" } } as Partial<DomainTileState>));
  }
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
    supportedTownKeysForTile: (p: string, x: number, y: number) => supportedTownKeysForTile(tiles, p, x, y),
    supportedDockKeysForTile: (p: string, x: number, y: number) => supportedDockKeysForTile(tiles, p, x, y),
    economicStructureForSupportedTown: (p: string, key: string, type: never) => economicStructureForSupportedTown(tiles, p, key, type),
    firstAvailableTownSupportTile: (p: string, key: string, type: never) => firstAvailableTownSupportTile(tiles, p, key, type),
    assignedTownKeyForSupportTile: (p: string, x: number, y: number) => assignedTownKeyForSupportTile(tiles, p, x, y),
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

const build = (x: number, y: number, structureType: string): CommandEnvelope =>
  ({ commandId: "cmd-1", playerId: ME, type: "BUILD_STRUCTURE", payloadJson: JSON.stringify({ x, y, structureType }) }) as CommandEnvelope;
const rejection = (events: SimulationEvent[]) =>
  events.find((e) => e.eventType === "COMMAND_REJECTED") as { code?: string; message?: string } | undefined;
const startedParts = (tiles: Map<string, DomainTileState>, type: string) =>
  [...tiles.values()].filter((t) => t.economicStructure?.type === type && t.economicStructure.status === "under_construction");

describe("one Great Project part per city", () => {
  it("rejects a second, different part in a city that already has one (clicked on the town)", () => {
    const { context, tiles, events } = setup([{ x: 11, y: 10, type: "SOVEREIGN_SIEGE_ENGINE_PART_1" }]);

    handleBuildStructureCommand(context, build(GREAT.x, GREAT.y, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(rejection(events)).toMatchObject({ code: "BUILD_INVALID" });
    expect(rejection(events)?.message).toMatch(/one Great Project part per city/);
    expect(startedParts(tiles, "SOVEREIGN_SIEGE_ENGINE_PART_2")).toHaveLength(0);
  });

  it("rejects it when targeting one of the city's support tiles directly", () => {
    const { context, events } = setup([{ x: 11, y: 10, type: "IMPERIAL_EXCHANGE_PART_3" }]);

    handleBuildStructureCommand(context, build(GREAT.x, GREAT.y + 2, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(rejection(events)?.message).toMatch(/one Great Project part per city/);
  });

  it("judges a support tile by the town it is assigned to, not a farther ring that also reaches it", () => {
    // The part belongs to SMALL; GREAT has none. (12,10) is in GREAT's ring too.
    const { context, events } = setup([{ x: 14, y: 10, type: "SOVEREIGN_SIEGE_ENGINE_PART_1" }]);

    handleBuildStructureCommand(context, build(12, 10, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(rejection(events)?.message).toMatch(/one Great Project part per city/);
  });

  it("still allows the first part in a city, even when a neighbouring town already holds one", () => {
    const { context, tiles, events } = setup([{ x: 14, y: 10, type: "SOVEREIGN_SIEGE_ENGINE_PART_1" }]);

    handleBuildStructureCommand(context, build(GREAT.x, GREAT.y, "SOVEREIGN_SIEGE_ENGINE_PART_2"));

    expect(rejection(events)).toBeUndefined();
    expect(startedParts(tiles, "SOVEREIGN_SIEGE_ENGINE_PART_2")).toHaveLength(1);
  });
});
