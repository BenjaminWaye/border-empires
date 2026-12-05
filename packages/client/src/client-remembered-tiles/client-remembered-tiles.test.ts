import { describe, expect, it } from "vitest";

import type { Tile } from "../client-types.js";
import { applyRememberedTiles, applyServerFogTileMemory } from "./client-remembered-tiles.js";

const createDeps = (tiles: Array<[string, Tile]> = []) => ({
  state: {
    me: "me",
    tiles: new Map<string, Tile>(tiles),
    tilesRevision: 0,
    tilesRevisionChangedKeys: new Set<string>(),
    tilesRevisionOverflowed: false,
    incomingAttacksByTile: new Map<string, { attackerName: string; resolvesAt: number }>(),
    discoveredTiles: new Set<string>(),
    upkeepLastTick: { foodCoverage: 1 }
  },
  keyFor: (x: number, y: number) => `${x},${y}`,
  mergeIncomingTileDetail: (_existing: Tile | undefined, incoming: Tile) => incoming,
  mergeServerTileWithOptimisticState: (tile: Tile) => tile
});

const rememberedFarm = {
  x: 10,
  y: 10,
  terrain: "LAND",
  ownerId: "rival",
  ownershipState: "SETTLED",
  economicStructureJson: JSON.stringify({ type: "FARM", status: "active", ownerId: "rival" }),
  visibilityState: "FOG"
};
const rememberedFarmland = { x: 14, y: 10, terrain: "LAND", resource: "FARM", visibilityState: "FOG" };
const rememberedWaystation = { x: 12, y: 10, terrain: "LAND", waystationJson: JSON.stringify({ activated: false }), visibilityState: "FOG" };

// Regression (playtest 2026-12-05): after a server restart, farms and a waystation seen earlier vanished from the
// fog. The INIT player now carries `rememberedTiles`, and the client paints them as remembered fogged tiles.
describe("applyRememberedTiles", () => {
  it("paints farmland, a farm and a waystation last seen under fog as fogged, explored tiles", () => {
    const deps = createDeps();
    expect(applyRememberedTiles(deps, [rememberedFarm, rememberedWaystation, rememberedFarmland]).size).toBe(3);
    expect(deps.state.tiles.get("14,10")).toMatchObject({ fogged: true, resource: "FARM" });
    expect(deps.state.tiles.get("10,10")).toMatchObject({ fogged: true, ownerId: "rival", economicStructure: { type: "FARM" } });
    expect(deps.state.tiles.get("12,10")).toMatchObject({ fogged: true, waystation: { activated: false } });
    expect(deps.state.discoveredTiles.has("10,10")).toBe(true);
    expect(deps.state.tilesRevision).toBe(1);
  });

  it("never overrides a tile in sight, or content this tab already remembers", () => {
    const deps = createDeps([
      ["10,10", { x: 10, y: 10, terrain: "LAND", fogged: false, ownerId: "me" }],
      ["12,10", { x: 12, y: 10, terrain: "LAND", fogged: true, fort: { status: "active" } as NonNullable<Tile["fort"]> }]
    ]);
    expect(applyRememberedTiles(deps, [rememberedFarm, rememberedWaystation]).size).toBe(0);
    expect(deps.state.tiles.get("10,10")).toMatchObject({ fogged: false, ownerId: "me" });
    expect(deps.state.tiles.get("12,10")?.waystation).toBeUndefined();
  });

  it("fills a bare fogged tile the tab knows only as explored", () => {
    const deps = createDeps([["10,10", { x: 10, y: 10, terrain: "LAND", fogged: true }]]);
    expect(applyRememberedTiles(deps, [rememberedFarm]).size).toBe(1);
    expect(deps.state.tiles.get("10,10")).toMatchObject({ fogged: true, economicStructure: { type: "FARM" } });
  });

  it("ignores a missing or malformed list", () => {
    const deps = createDeps();
    expect(applyRememberedTiles(deps, undefined).size).toBe(0);
    expect(applyRememberedTiles(deps, [{ x: 1.5, y: 2 }, "3,4", null]).size).toBe(0);
    expect(deps.state.tilesRevision).toBe(0);
  });

  it("applies remembered structures before the lost-land owners from the same INIT", () => {
    const deps = createDeps();
    applyServerFogTileMemory(deps, { rememberedTiles: [rememberedFarm], lostTiles: [{ x: 10, y: 10, ownerId: "barbarian-1" }, { x: 3, y: 3, ownerId: "barbarian-1" }] });
    expect(deps.state.tiles.get("10,10")?.ownerId).toBe("rival"); // the remembered owner already says who holds it
    expect(deps.state.tiles.get("3,3")).toMatchObject({ ownerId: "barbarian-1", fogged: true });
  });

  it("keeps a remembered tile's owner over an older lost-land owner, even when it remembers none", () => {
    const deps = createDeps();
    const neutralFarmland = { ...rememberedFarmland, x: 3, y: 3 }; // lost, went neutral, then left sight
    applyServerFogTileMemory(deps, { rememberedTiles: [neutralFarmland], lostTiles: [{ x: 3, y: 3, ownerId: "barbarian-1" }] });
    expect(deps.state.tiles.get("3,3")?.ownerId).toBeUndefined();
    expect(deps.state.tiles.get("3,3")).toMatchObject({ fogged: true, resource: "FARM" });
  });
});
