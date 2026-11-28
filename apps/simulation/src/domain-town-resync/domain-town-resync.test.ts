import { describe, expect, it } from "vitest";
import type { CommandEnvelope, SimulationEvent } from "@border-empires/sim-protocol";
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { handleChooseDomainCommand, type RuntimeProgressionCommandContext } from "../runtime-progression-command-handlers.js";

// First-15 playtest round 3 (pt-optimiser): after Founding Concession the Economy panel read Towns +28.8/day with
// 2 FOOD slots waived, while the town screen kept +19/day and 4 slots. CHOOSE_DOMAIN invalidated the tile-yield
// context but sent no town tile, so the client never got the town's new goldPerMinute / foodSlotDemand.

const player = (): DomainPlayer =>
  ({
    id: "p1",
    isAi: false,
    points: 100,
    manpower: 150,
    techIds: new Set(["trade"]),
    domainIds: new Set<string>(),
    mods: { attack: 1, defense: 1, income: 1, vision: 1 },
    techRootId: "rewrite-local",
    allies: new Set<string>()
  }) as DomainPlayer;

const townTile = (x: number, ownerId: string): DomainTileState =>
  ({ x, y: 0, terrain: "LAND", ownerId, ownershipState: "SETTLED", town: { type: "FARMING", populationTier: "TOWN" } }) as DomainTileState;

const run = () => {
  const actor = player();
  const tiles = new Map<string, DomainTileState>([
    ["1,0", townTile(1, "p1")],
    ["2,0", townTile(2, "p1")],
    ["3,0", { x: 3, y: 0, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED" } as DomainTileState]
  ]);
  const events: SimulationEvent[] = [];
  const order: string[] = [];
  const context = {
    players: new Map([["p1", actor]]),
    tiles,
    emitEvent: (event: SimulationEvent) => { events.push(event); },
    emitPlayerStateUpdate: () => {},
    tileDeltaFromState: (tile: DomainTileState) => {
      order.push(`delta ${tile.x},${tile.y}`);
      return { x: tile.x, y: tile.y };
    },
    replaceTileState: () => {},
    autoClaimFrontier: () => {},
    setTileState: () => {},
    invalidateTileStringifyCache: () => {},
    summaryForPlayer: () => ({ ownedTownTierByTile: new Map([["1,0", "TOWN"], ["2,0", "TOWN"]]), ownedAfcTileKeys: new Set() }) as never,
    invalidateEconomySnapshot: () => {},
    invalidateTileYieldContext: () => { order.push("invalidate"); },
    invalidateUpkeepAccrual: () => {},
    resyncVisionRadius: () => {},
    incomePerMinuteForPlayer: () => 0,
    resourceSlotSupplyForPlayer: () => ({ FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }),
    resourceSlotDemandForPlayer: () => ({ FOOD: 0, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 }),
    invalidateResourceSlotDemand: () => {},
    resyncRevealedResourceTilesForPlayer: () => {},
    maintainAutoSettleEligibility: () => {},
    sweepFrontierResourceTechUnlock: () => {}
  } as unknown as RuntimeProgressionCommandContext;
  handleChooseDomainCommand(context, {
    commandId: "cmd-1",
    playerId: "p1",
    commandType: "CHOOSE_DOMAIN",
    payloadJson: JSON.stringify({ domainId: "mercantile-charter" })
  } as CommandEnvelope);
  return { actor, events, order };
};

describe("CHOOSE_DOMAIN re-sends the player's towns", () => {
  it("emits a tile delta for every owned town, built after the tile-yield context was dropped", () => {
    const { actor, events, order } = run();
    expect(actor.domainIds?.has("mercantile-charter")).toBe(true);
    const batch = events.find((event) => event.eventType === "TILE_DELTA_BATCH");
    expect(batch && "tileDeltas" in batch ? batch.tileDeltas : []).toEqual([{ x: 1, y: 0 }, { x: 2, y: 0 }]);
    expect(order.indexOf("invalidate")).toBeLessThan(order.indexOf("delta 1,0"));
    const resolvedAt = events.findIndex((event) => event.eventType === "COMMAND_RESOLVED");
    expect(events.indexOf(batch!)).toBeLessThan(resolvedAt);
  });
});
