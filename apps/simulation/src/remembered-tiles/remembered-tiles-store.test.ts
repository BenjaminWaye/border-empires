import type { DomainTileState } from "@border-empires/game-domain";
import { describe, expect, it } from "vitest";

import { applySimulationEventsToRecoveredState, type RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { rememberingCoverageEdge } from "../runtime/runtime-snapshot-sidecars.js";
import { buildWorldgenBaselineIndex, compactSnapshotForStorage, expandSnapshotFromStorage } from "../snapshot-compaction/snapshot-compaction.js";
import { VisibilityCoverageCache } from "../visibility-coverage-raster.js";
import { RememberedTilesStore, hasRememberableContent, rememberedTilesStats } from "./remembered-tiles-store.js";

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
    const store = new RememberedTilesStore(2);
    store.onCoverageEdge("p1", "1,1", false, farm(1, 1));
    store.onCoverageEdge("p1", "2,2", false, farm(2, 2));
    store.onCoverageEdge("p1", "1,1", false, farm(1, 1)); // recaptured: now the newest
    store.onCoverageEdge("p1", "3,3", false, farm(3, 3));
    expect(store.wireFor("p1", reveal).map((t) => `${t.x},${t.y}`)).toEqual(["1,1", "3,3"]);
    expect(store.stats()).toEqual({ players: 1, tiles: 2, evictedTotal: 1 });
    expect(rememberedTilesStats(store.exportSnapshot(), 2)).toEqual({ players: 1, tiles: 2, playersAtCap: 1 });
  });

  it("restores a snapshot, skips malformed entries, and keeps a newer live capture", () => {
    const source = new RememberedTilesStore();
    source.onCoverageEdge("p1", "5,6", false, farm(5, 6, "old-owner"));
    source.onCoverageEdge("p1", "7,7", false, waystation(7, 7));
    const restored = new RememberedTilesStore();
    restored.onCoverageEdge("p1", "5,6", false, farm(5, 6, "new-owner"));
    restored.restore([...source.exportSnapshot(), { playerId: "", tiles: [] }, { playerId: "p2", tiles: [{ x: "bad" }] }] as never);
    expect(restored.wireFor("p1", reveal).map((t) => [t.x, t.y, t.ownerId])).toEqual([[5, 6, "new-owner"], [7, 7, undefined]]);
    expect(restored.wireFor("p2", reveal)).toEqual([]);
    expect(() => restored.restore("garbage" as never)).not.toThrow();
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
