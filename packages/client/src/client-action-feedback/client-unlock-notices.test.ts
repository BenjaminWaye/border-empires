import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { handleTileDeltaBatchMessage, type TileDeltaBatchHandlerDeps } from "../client-tile-delta-batch-handler/client-tile-delta-batch-handler.js";
import { applyPlayerResourceState } from "../client-diplomacy-trade/client-player-resource-state.js";
import { announceColonialCharterEngines, noteUmbriteStock, resetUnlockNotices } from "./client-unlock-notices.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);
const batchDeps = (state: ReturnType<typeof createInitialState>): TileDeltaBatchHandlerDeps => ({
  state, keyFor,
  mergeIncomingTileDetail: (existing, incoming) => ({ ...existing, ...incoming }),
  mergeServerTileWithOptimisticState: (t) => t,
  clearRenderCaches: vi.fn(), buildMiniMapBase: vi.fn(), frontierQueueDebug: vi.fn(), clearLateFrontierAck: vi.fn(),
  currentActionCanResolveFromFrontierOwnership: () => false, currentActionCanResolveFromPostCombatTileSync: () => false,
  resolveFrontierCapture: vi.fn(), openSingleTileActionMenu: vi.fn(), renderHud: vi.fn(), requestViewRefresh: vi.fn(), pushFeed: vi.fn()
});
const engineTile = (x: number, y: number): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", economicStructure: { ownerId: "p1", type: "INCUBATION_ENGINE", status: "active" } }) as Tile;

afterEach(() => {
  resetActionMarkers();
  resetUnlockNotices();
});

describe("Colonial Charter engines", () => {
  it("announces the charter's batch once, on the first engine", () => {
    const tiles = new Map([["2,3", engineTile(2, 3)], ["6,7", engineTile(6, 7)]]);
    const at = (x: number, y: number) => tiles.get(keyFor(x, y));
    announceColonialCharterEngines("afc-colonial-charter:p1:100", [{ x: 2, y: 3 }, { x: 6, y: 7 }], at, "p1");
    expect(labels()).toEqual(["2 free Incubation Engines@2,3"]);
  });

  it("ignores any other batch touching an engine (a refresh, a player's own build)", () => {
    const tiles = new Map([["2,3", engineTile(2, 3)]]);
    announceColonialCharterEngines("some-command", [{ x: 2, y: 3 }], (x, y) => tiles.get(keyFor(x, y)), "p1");
    announceColonialCharterEngines(undefined, [{ x: 2, y: 3 }], (x, y) => tiles.get(keyFor(x, y)), "p1");
    expect(labels()).toEqual([]);
  });

  it("fires from the tile-delta handler for the charter batch", () => {
    const state = createInitialState();
    state.me = "p1";
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", commandId: "afc-colonial-charter:p1:5", tiles: [{ x: 2, y: 3, ownerId: "p1", ownershipState: "SETTLED", economicStructureJson: JSON.stringify({ ownerId: "p1", type: "INCUBATION_ENGINE", status: "active" }) }] }, batchDeps(state));
    expect(labels()).toEqual(["Free Incubation Engine@2,3"]);
  });
});

describe("AFC Module docked", () => {
  it("names the module that newly docked on the player's AFC, and not again on a refresh", () => {
    const state = createInitialState();
    state.me = "p1";
    state.techCatalog = [{ id: "masonry", name: "Masonry" }] as typeof state.techCatalog;
    const afcTile = { x: 40, y: 22, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", afc: { ownerId: "p1", status: "active", modules: [] } } as unknown as Tile;
    state.tiles.set("40,22", afcTile);
    const afcJson = (modules: string[]) => JSON.stringify({ ownerId: "p1", status: "active", modules });
    const update = (modules: string[]) => ({ type: "TILE_DELTA_BATCH", tiles: [{ x: 40, y: 22, ownerId: "p1", ownershipState: "SETTLED", afcJson: afcJson(modules) }] });
    handleTileDeltaBatchMessage(update(["masonry"]), batchDeps(state));
    handleTileDeltaBatchMessage(update(["masonry"]), batchDeps(state));
    expect(labels()).toEqual(["Masonry docked@40,22"]);
  });
});

describe("first Umbrite", () => {
  const umbriteTile = { x: 9, y: 9, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", resource: "UMBRITE" } as Tile;

  it("takes the first reading as a baseline: Umbrite already held on login is not news", () => {
    expect(noteUmbriteStock(4, [umbriteTile], "p1")).toBeUndefined();
    expect(noteUmbriteStock(6, [umbriteTile], "p1")).toBeUndefined();
    expect(labels()).toEqual([]);
  });

  it("fires once, the first time the stockpile goes from none to some", () => {
    noteUmbriteStock(0, [umbriteTile], "p1");
    expect(noteUmbriteStock(1, [umbriteTile], "p1")).toEqual({ x: 9, y: 9 });
    noteUmbriteStock(0, [umbriteTile], "p1");
    noteUmbriteStock(2, [umbriteTile], "p1");
    expect(labels()).toEqual(["First Umbrite@9,9"]);
  });

  it("is read from each PLAYER_UPDATE's resource state", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("9,9", umbriteTile);
    applyPlayerResourceState(state, {});
    state.strategicResources = { ...state.strategicResources, UMBRITE: 3 };
    applyPlayerResourceState(state, {});
    expect(labels()).toEqual(["First Umbrite@9,9"]);
  });
});
