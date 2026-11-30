import { describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import type { AiHouseBandPath } from "./ai-house-band.js";
import { SpawnPlacementIndex } from "./spawn-placement-index.js";

// 60x60 of land with a town and farms every 20 tiles. Its live fair-spawn
// roster includes (32,53), 27 tiles from (59,59), and (12,7)/(34,7), 52 away.
const buildTiles = (): DomainTileState[] => {
  const tiles: DomainTileState[] = [];
  for (let y = 0; y < 60; y += 1) for (let x = 0; x < 60; x += 1) tiles.push({ x, y, terrain: "LAND" });
  const byKey = new Map(tiles.map((tile) => [simulationTileKey(tile.x, tile.y), tile]));
  for (let y = 10; y < 60; y += 20) for (let x = 10; x < 60; x += 20) {
    byKey.get(simulationTileKey(x, y))!.town = { type: "MARKET", populationTier: "TOWN" } as DomainTileState["town"];
    for (let dx = 1; dx <= 4; dx += 1) byKey.get(simulationTileKey(x + dx, y))!.resource = "FARM";
  }
  return tiles;
};

const withOwner = (tiles: DomainTileState[], x: number, y: number, ownerId: string, ownershipState: DomainTileState["ownershipState"]): DomainTileState[] =>
  tiles.map((tile) => (tile.x === x && tile.y === y ? { ...tile, ownerId, ownershipState } : tile));

const landingOf = (runtime: SimulationRuntime, playerId: string): { x: number; y: number } | undefined => {
  const afc = runtime.exportSnapshotSections().initialState.tiles.find((tile) => tile.ownerId === playerId && tile.afc);
  return afc ? { x: afc.x, y: afc.y } : undefined;
};

const joinWith = (tiles: RecoveredSimulationState["tiles"], players: [string, ReturnType<typeof buildPlayer>][], joinerId = "joiner") => {
  // The saved roster is this map's own live roster (the runtime's world is larger than the 60x60 of land).
  const fairSpawnSites = [...new SpawnPlacementIndex().fairSpawnSites(new Map(buildTiles().map((tile) => [simulationTileKey(tile.x, tile.y), tile])))];
  const runtime = new SimulationRuntime({ now: () => 1_000, initialPlayers: new Map(players), initialState: { tiles, activeLocks: [], fairSpawnSites } });
  const picks: AiHouseBandPath[] = [];
  const landed = runtime.ensurePlayerHasSpawnTerritory(joinerId, undefined, undefined, { requireViableSite: true, onAiHouseBandPick: (path) => picks.push(path) });
  return { runtime, landed, picks };
};

describe("human join lands near an AI House", () => {
  it("lands a joining human 20-35 tiles from the nearest AI House instead of at the farthest site", () => {
    const tiles = withOwner(buildTiles(), 59, 59, "ai-1", "SETTLED");
    const { runtime, landed, picks } = joinWith(tiles, [["ai-1", buildPlayer("ai-1", { isAi: true })]]);
    expect(landed).toBe(true);
    expect(landingOf(runtime, "joiner")).toEqual({ x: 32, y: 53 });
    expect(picks).toEqual(["band"]);
  });

  it("ignores Insurgent land: with only Insurgents on the map the join keeps the farthest site", () => {
    const tiles = withOwner(buildTiles(), 59, 59, "barbarian-1", "BARBARIAN");
    const { runtime, landed, picks } = joinWith(tiles, [["barbarian-1", buildPlayer("barbarian-1")]]);
    expect(landed).toBe(true);
    expect(landingOf(runtime, "joiner")).not.toEqual({ x: 32, y: 53 });
    expect(picks).toEqual(["no_ai"]);
  });

  it("leaves an AI House's own landing on the farthest-site pick", () => {
    const tiles = withOwner(buildTiles(), 59, 59, "ai-1", "SETTLED");
    const { runtime, landed, picks } = joinWith(tiles, [["ai-1", buildPlayer("ai-1", { isAi: true })], ["ai-2", buildPlayer("ai-2", { isAi: true })]], "ai-2");
    expect(landed).toBe(true);
    const site = landingOf(runtime, "ai-2")!;
    expect(Math.max(Math.abs(site.x - 59), Math.abs(site.y - 59))).toBe(52);
    expect(picks).toEqual([]);
  });
});

describe("SpawnPlacementIndex.claimFairSpawnSite with an AI House band", () => {
  const tiles = new Map(buildTiles().map((tile) => [simulationTileKey(tile.x, tile.y), tile]));
  const aiAt = (x: number, y: number) => Math.max(Math.abs(x - 59), Math.abs(y - 59));
  const preference = { aiHouseDistanceAt: aiAt, otherHumanDistanceAt: () => undefined };

  it("still applies the caller's availability check (rival-reach clearance) before the band", () => {
    const index = new SpawnPlacementIndex();
    // (32,53) is the in-band best; pretend a rival's reach covers its disk.
    const outsideReach = (x: number, y: number): boolean => !(x === 32 && y === 53);
    const claimed = index.claimFairSpawnSite(tiles, outsideReach, undefined, preference);
    expect(claimed).toEqual({ x: 57, y: 30, aiHouseBand: "band" });
  });

  it("falls back to the site nearest the band when no eligible site is in it", () => {
    const index = new SpawnPlacementIndex();
    const farOnly = (x: number, y: number): boolean => aiAt(x, y) > 35;
    // Remaining AI distances: 52, 47, 51, 47 -> 47 is nearest the band; (12,33) has the lower y.
    expect(index.claimFairSpawnSite(tiles, farOnly, undefined, preference)).toEqual({ x: 12, y: 33, aiHouseBand: "nearest_band" });
  });

  it("lets a rally anchor win over the band", () => {
    const index = new SpawnPlacementIndex();
    expect(index.claimFairSpawnSite(tiles, () => true, { x: 12, y: 7 }, preference)).toEqual({ x: 12, y: 7 });
  });
});
