import type { DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";

import { applySimulationEventsToRecoveredState, type RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { rememberingCoverageEdge } from "../runtime/runtime-snapshot-sidecars.js";
import { buildWorldgenBaselineIndex, compactSnapshotForStorage, expandSnapshotFromStorage } from "../snapshot-compaction/snapshot-compaction.js";
import { VisibilityCoverageCache } from "../visibility-coverage-raster.js";
import { RememberedTilesStore, hasRememberableContent, rememberedTilesEvictedTotal, rememberedTilesStats } from "./remembered-tiles-store.js";

const farm = (x: number, y: number, ownerId = "rival"): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", economicStructure: { type: "FARM", status: "active" } }) as unknown as DomainTileState;
const waystation = (x: number, y: number): DomainTileState =>
  ({ x, y, terrain: "LAND", waystation: { activated: false } }) as unknown as DomainTileState;
const bare = (x: number, y: number): DomainTileState => ({ x, y, terrain: "LAND" });
const farmland = (x: number, y: number): DomainTileState => ({ x, y, terrain: "LAND", resource: "FARM" } as DomainTileState);
const reveal = (resource: string | undefined) => resource;

describe("RememberedTilesStore", () => {
  it("keeps what stood on a tile as it left vision, and serves it as a fogged wire tile", () => {
    const store = new RememberedTilesStore();
    store.onCoverageEdge("p1", "5,6", false, farm(5, 6));
    const [tile] = store.wireFor("p1", reveal);
    expect(tile).toMatchObject({ x: 5, y: 6, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED", visibilityState: "FOG" });
    expect(JSON.parse(tile!.economicStructureJson!)).toEqual({ type: "FARM", status: "active" });
  });

  it("keeps farmland and other resources, gated by the viewer's tech when sent", () => {
    const store = new RememberedTilesStore();
    store.onCoverageEdge("p1", "3,3", false, farmland(3, 3));
    store.onCoverageEdge("p1", "4,4", false, { ...bare(4, 4), resource: "GEMS" } as DomainTileState);
    expect(store.wireFor("p1", reveal).map((t) => t.resource)).toEqual(["FARM", "GEMS"]);
    const hidesGems = (resource: string | undefined) => (resource === "GEMS" ? undefined : resource);
    expect(store.wireFor("p1", hidesGems).map((t) => [t.x, t.resource])).toEqual([[3, "FARM"], [4, undefined]]);
  });

  it("forgets a tile when it comes back into vision, and when it was last seen bare", () => {
    const store = new RememberedTilesStore();
    store.onCoverageEdge("p1", "5,6", false, farm(5, 6));
    store.onCoverageEdge("p1", "5,6", true, farm(5, 6));
    expect(store.wireFor("p1", reveal)).toEqual([]);

    store.onCoverageEdge("p1", "7,7", false, waystation(7, 7));
    store.onCoverageEdge("p1", "7,7", false, bare(7, 7)); // razed before it left sight again
    expect(store.wireFor("p1", reveal)).toEqual([]);
  });

  it("does not remember bare land or transient markers", () => {
    expect(hasRememberableContent(bare(1, 1))).toBe(false);
    expect(hasRememberableContent({ ...bare(1, 1), muster: {} } as unknown as DomainTileState)).toBe(false);
    expect(hasRememberableContent({ ...bare(1, 1), dockId: "d1" })).toBe(true);
    expect(hasRememberableContent(waystation(1, 1))).toBe(true);
  });

  it("caps each player's memory, evicting the oldest capture first", () => {
    const store = new RememberedTilesStore({ structuresPerPlayer: 2 });
    const evictedBefore = rememberedTilesEvictedTotal();
    store.onCoverageEdge("p1", "1,1", false, farm(1, 1));
    store.onCoverageEdge("p1", "2,2", false, farm(2, 2));
    store.flush();
    store.onCoverageEdge("p1", "1,1", false, farm(1, 1)); // recaptured: now the newest
    store.flush();
    store.onCoverageEdge("p1", "3,3", false, farm(3, 3));
    expect(store.wireFor("p1", reveal).map((t) => `${t.x},${t.y}`)).toEqual(["1,1", "3,3"]);
    expect(store.stats()).toMatchObject({ players: 1, tiles: 2 });
    expect(rememberedTilesEvictedTotal() - evictedBefore).toBe(1);
    expect(rememberedTilesStats(store.exportSnapshot())).toMatchObject({ players: 1, tiles: 2 });
  });

  it("caps resources apart from structures, so a sweep over farmland never pushes out a town", () => {
    const store = new RememberedTilesStore({ structuresPerPlayer: 5, resourcesPerPlayer: 2 });
    store.onCoverageEdge("p1", "9,9", false, waystation(9, 9));
    for (let x = 0; x < 6; x += 1) store.onCoverageEdge("p1", `${x},0`, false, farmland(x, 0));
    expect(store.wireFor("p1", reveal).map((t) => `${t.x},${t.y}`)).toEqual(["9,9", "4,0", "5,0"]);
  });

  // Fast playtest run 15: a reload left another House's explored land without its border.
  it("keeps another House's bare garrisoned land, apart from the rest, and nobody else's", () => {
    const land = (x: number, ownerId: string, ownershipState = "SETTLED") => ({ ...bare(x, 1), ownerId, ownershipState }) as DomainTileState;
    const store = new RememberedTilesStore({ territoryPerPlayer: 2, total: 4 });
    store.onCoverageEdge("p1", "9,9", false, farm(9, 9));
    for (const x of [1, 2, 3]) store.onCoverageEdge("p1", `${x},1`, false, land(x, "rival"));
    store.onCoverageEdge("p1", "4,1", false, land(4, "p1"));
    store.onCoverageEdge("p1", "6,1", false, land(6, "barbarian-1", "FRONTIER"));
    expect(store.wireFor("p1", reveal).map((t) => [t.x, t.ownerId])).toEqual([[9, "rival"], [2, "rival"], [3, "rival"]]);
    expect(store.recall("p1", "2,1")).toBeUndefined(); // nothing stands there
    const restored = new RememberedTilesStore();
    restored.restore(store.exportSnapshot());
    expect(restored.stats().tiles).toBe(3);
    // Claimed land is kept too (round 7: a drone report led to land that looked empty), and goes first at the cap.
    store.onCoverageEdge("p1", "5,1", false, land(5, "rival", "FRONTIER"));
    expect(store.wireFor("p1", reveal).map((t) => [t.x, t.ownershipState])).toEqual([[9, "SETTLED"], [2, "SETTLED"], [3, "SETTLED"], [5, "FRONTIER"]]);
    // The global cap gives up bare land before anything standing on a tile.
    store.onCoverageEdge("p1", "8,8", false, farm(8, 8));
    store.onCoverageEdge("p1", "7,7", false, farm(7, 7));
    expect(store.wireFor("p1", reveal).map((t) => t.x)).toEqual([9, 8, 7, 3]);
  });

  // Six-player playtest 2027-01-01 (pt-oldphone): the camp a regiment was trained for read "Last seen unclaimed" after a reload.
  it("keeps an Insurgent camp, and not the open land they hold", () => {
    const store = new RememberedTilesStore();
    const camp = (x: number, ownershipState: string) => ({ ...bare(x, 1), ownerId: "barbarian-1", ownershipState }) as DomainTileState;
    store.onCoverageEdge("p1", "1,1", false, camp(1, "SETTLED"));
    store.onCoverageEdge("p1", "2,1", false, camp(2, "FRONTIER"));
    expect(store.wireFor("p1", reveal)).toMatchObject([{ x: 1, ownerId: "barbarian-1", ownershipState: "SETTLED", visibilityState: "FOG" }]);
  });

  it("caps the total across players, trimming the largest memory first", () => {
    const store = new RememberedTilesStore({ total: 3 });
    store.onCoverageEdge("small", "1,1", false, farm(1, 1));
    for (let x = 0; x < 3; x += 1) store.onCoverageEdge("big", `${x},5`, false, farmland(x, 5));
    expect(store.stats()).toMatchObject({ tiles: 3 });
    expect(store.wireFor("small", reveal)).toHaveLength(1);
    expect(store.wireFor("big", reveal).map((t) => t.x)).toEqual([1, 2]);
  });

  it("never keeps muster or sabotage markers on a remembered tile", () => {
    const store = new RememberedTilesStore();
    store.onCoverageEdge("p1", "5,6", false, { ...farm(5, 6), muster: { playerId: "rival" }, sabotage: { until: 1 } } as unknown as DomainTileState);
    const [tile] = store.wireFor("p1", reveal);
    expect(tile).not.toHaveProperty("musterJson");
    expect(tile).not.toHaveProperty("sabotageJson");
    expect(tile).toHaveProperty("economicStructureJson");
  });

  it("restores a snapshot and skips malformed entries", () => {
    const source = new RememberedTilesStore();
    source.onCoverageEdge("p1", "5,6", false, farm(5, 6, "old-owner"));
    source.onCoverageEdge("p1", "7,7", false, waystation(7, 7));
    const restored = new RememberedTilesStore();
    restored.onCoverageEdge("p1", "5,6", false, farm(5, 6, "new-owner"));
    restored.restore([...source.exportSnapshot(), { playerId: "", x: 1, y: 1, terrain: "LAND" }, { playerId: "p2", x: "bad" }] as never);
    // Restore runs before any live capture can matter at boot; it unions, newest put wins the slot.
    expect(restored.wireFor("p1", reveal).map((t) => [t.x, t.y]).sort()).toEqual([[5, 6], [7, 7]]);
    expect(restored.wireFor("p2", reveal)).toEqual([]);
    expect(() => restored.restore("garbage" as never)).not.toThrow();
  });

  // Regression (watchtower removal, 2026-12-23): fog memory saved while
  // world-generated Watchtower sites existed holds them. A tile remembered
  // only for its watchtower is dropped; one with more keeps the rest.
  it("drops remembered watchtower sites from a snapshot saved before their removal", () => {
    const restored = new RememberedTilesStore();
    restored.restore([
      { playerId: "p1", x: 1, y: 1, terrain: "LAND", watchtower: { activated: false } },
      { playerId: "p1", x: 2, y: 2, terrain: "LAND", resource: "FARM", watchtower: { activated: true } }
    ] as never);
    expect(restored.exportSnapshot()).toEqual([{ playerId: "p1", x: 2, y: 2, terrain: "LAND", resource: "FARM" }]);
  });

  it("drops players that no longer exist", () => {
    const store = new RememberedTilesStore();
    store.onCoverageEdge("gone", "1,1", false, farm(1, 1));
    store.retainOnly(() => false);
    expect(store.exportSnapshot()).toEqual([]);
  });
});

describe("remembered tiles on real coverage edges", () => {
  const setup = () => {
    const store = new RememberedTilesStore();
    const tiles = new Map<string, DomainTileState>([["10,10", farm(10, 10)]]);
    const players = new Map([["human", { isAi: false }], ["ai-1", { isAi: true }]]);
    const cache = new VisibilityCoverageCache(64, 64, undefined, undefined, rememberingCoverageEdge({ rememberedTiles: store, tiles: () => tiles, players: () => players, next: () => {} }));
    return { store, cache };
  };

  it("records a farm a human stops seeing, and drops it when they see it again", () => {
    const { store, cache } = setup();
    cache.addCells("human", ["10,10"]);
    expect(store.wireFor("human", reveal)).toEqual([]);
    cache.removeCells("human", ["10,10"]);
    expect(store.wireFor("human", reveal).map((t) => `${t.x},${t.y}`)).toEqual(["10,10"]);
    cache.addCells("human", ["10,10"]);
    expect(store.wireFor("human", reveal)).toEqual([]);
  });

  it("ignores coverage removed and re-added in one operation (drone step, vision resync), even at the cap", async () => {
    const store = new RememberedTilesStore({ structuresPerPlayer: 1 });
    const tiles = new Map<string, DomainTileState>([["10,10", farm(10, 10)], ["30,30", waystation(30, 30)]]);
    const players = new Map([["human", { isAi: false }]]);
    const cache = new VisibilityCoverageCache(64, 64, undefined, undefined, rememberingCoverageEdge({ rememberedTiles: store, tiles: () => tiles, players: () => players, next: () => {} }));
    cache.addCells("human", ["30,30"]);
    cache.removeCells("human", ["30,30"]); // a real leave: the waystation is remembered
    await Promise.resolve();
    cache.addCells("human", ["10,10"]);
    const evictedBefore = rememberedTilesEvictedTotal();
    cache.removeCells("human", ["10,10"]);
    cache.addCells("human", ["10,10"]); // same operation: back in sight
    await Promise.resolve();
    expect(store.wireFor("human", reveal).map((t) => `${t.x},${t.y}`)).toEqual(["30,30"]);
    expect(rememberedTilesEvictedTotal()).toBe(evictedBefore);
  });

  it("never records for AI viewers, who have no fog to draw", () => {
    const { store, cache } = setup();
    cache.addCells("ai-1", ["10,10"]);
    cache.removeCells("ai-1", ["10,10"]);
    expect(store.exportSnapshot()).toEqual([]);
  });
});

// The saved memory must survive every step a real restart takes.
describe("remembered tiles in snapshots", () => {
  const store = new RememberedTilesStore();
  store.onCoverageEdge("p1", "0,0", false, farm(0, 0));
  const rememberedTiles = store.exportSnapshot();
  const baselineTiles: RecoveredSimulationState["tiles"] = [{ x: 0, y: 0, terrain: "LAND" }];

  it("survives compaction and expansion", async () => {
    const compact = await compactSnapshotForStorage(
      { initialState: { tiles: [...baselineTiles], activeLocks: [], rememberedTiles }, commandEvents: [] },
      buildWorldgenBaselineIndex(baselineTiles)
    );
    const expanded = expandSnapshotFromStorage(JSON.parse(JSON.stringify(compact)), baselineTiles);
    expect(expanded.initialState.rememberedTiles).toEqual(rememberedTiles);
  });

  it("survives event-recovery replay", () => {
    const recovered = applySimulationEventsToRecoveredState({ tiles: [...baselineTiles], activeLocks: [], rememberedTiles }, []);
    expect(recovered.rememberedTiles).toEqual(rememberedTiles);
  });
});

describe("remembered Sovereign Siege Engines", () => {
  const engine = { x: 1, y: 1, terrain: "LAND", ownerId: "p2", economicStructure: { ownerId: "p2", type: "SOVEREIGN_SIEGE_ENGINE", status: "active" } } as DomainTileState;
  const keys = (store: RememberedTilesStore): string[] => store.exportSnapshot().map((t) => `${t.x},${t.y}`);

  it("outlast the per-player and total caps while anything else can go", () => {
    for (const limits of [{ structuresPerPlayer: 2 }, { total: 2 }]) {
      const store = new RememberedTilesStore(limits);
      store.rememberInSight("p1", engine);
      for (const x of [10, 11, 12]) store.onCoverageEdge("p1", `${x},5`, false, waystation(x, 5));
      expect(keys(store)).toEqual(["1,1", "12,5"]);
    }
  });

  it("still respect the cap when nothing else is left", () => {
    const store = new RememberedTilesStore({ structuresPerPlayer: 1 });
    store.rememberInSight("p1", engine);
    store.rememberInSight("p1", { ...engine, x: 2 });
    expect(keys(store)).toEqual(["2,1"]);
  });
});
