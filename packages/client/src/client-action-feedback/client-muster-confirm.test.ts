import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { handleTileDeltaBatchMessage, type TileDeltaBatchHandlerDeps } from "../client-tile-delta-batch-handler/client-tile-delta-batch-handler.js";
import { createClientOptimisticStateController } from "../client-optimistic-state/client-optimistic-state.js";
import { dispatchMusterTileAction } from "../client-muster-tile-actions.js";
import { confirmMusterOrdersFromTiles, expectMusterConfirmation, MUSTER_CONFIRM_WAIT_MS, resetMusterConfirmations } from "./client-muster-confirm.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);
const flag = (ownerId: string) => ({ ownerId, amount: 20, mode: "HOLD" as const, updatedAt: 1 });
const tile = (extra: Partial<Tile> = {}): Tile => ({ x: 4, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", ...extra }) as Tile;
const batchDeps = (state: ReturnType<typeof createInitialState>): TileDeltaBatchHandlerDeps => ({
  state, keyFor,
  // The real merge: it is what drops a cleared flag (an identity stub would keep it).
  mergeIncomingTileDetail: createClientOptimisticStateController({ state, keyFor, terrainAt: () => "LAND", tileVisibilityStateAt: () => "visible" }).mergeIncomingTileDetail,
  mergeServerTileWithOptimisticState: (t) => t,
  clearRenderCaches: vi.fn(), buildMiniMapBase: vi.fn(), frontierQueueDebug: vi.fn(), clearLateFrontierAck: vi.fn(),
  currentActionCanResolveFromFrontierOwnership: () => false, currentActionCanResolveFromPostCombatTileSync: () => false,
  resolveFrontierCapture: vi.fn(), openSingleTileActionMenu: vi.fn(), renderHud: vi.fn(), requestViewRefresh: vi.fn(), pushFeed: vi.fn()
});

afterEach(() => {
  resetMusterConfirmations();
  resetActionMarkers();
});

describe("flag order confirmation", () => {
  it("says \"Flag disbanded\" only once the server's tile shows the flag gone", () => {
    const state = createInitialState();
    state.me = "p1";
    const withFlag = tile({ muster: flag("p1") });
    state.tiles.set("4,5", withFlag);
    const sendGameMessage = vi.fn(() => true);
    dispatchMusterTileAction("muster_clear", withFlag, { state, sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn() });
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "CLEAR_MUSTER", x: 4, y: 5 });
    expect(labels()).toEqual([]);
    // An unrelated update that still carries the flag confirms nothing.
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "p1", ownershipState: "SETTLED", musterJson: JSON.stringify(flag("p1")) }] }, batchDeps(state));
    expect(labels()).toEqual([]);
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "p1", ownershipState: "SETTLED", musterJson: "" }] }, batchDeps(state));
    expect(labels()).toEqual(["Flag disbanded@4,5"]);
  });

  it("says \"Flag sent home\" for an ally's flag on your land", () => {
    expectMusterConfirmation("4,5", "clear", tile({ muster: flag("ally") }), "p1", 0);
    confirmMusterOrdersFromTiles(["4,5"], () => tile(), "p1", 10);
    expect(labels()).toEqual(["Flag sent home@4,5"]);
  });

  it("never says \"Flag disbanded\" for a flag lost when the tile was captured", () => {
    expectMusterConfirmation("4,5", "clear", tile({ muster: flag("p1") }), "p1", 0);
    confirmMusterOrdersFromTiles(["4,5"], () => tile({ ownerId: "enemy" }), "p1", 10);
    // Even if the tile comes back later without the flag, the stale order is gone.
    confirmMusterOrdersFromTiles(["4,5"], () => tile(), "p1", 20);
    expect(labels()).toEqual([]);
  });

  it("says \"Flag raised\" when a new flag shows up, once", () => {
    expectMusterConfirmation("4,5", "raise", tile(), "p1", 0);
    confirmMusterOrdersFromTiles(["4,5"], () => tile(), "p1", 10);
    expect(labels()).toEqual([]);
    confirmMusterOrdersFromTiles(["4,5"], () => tile({ muster: flag("p1") }), "p1", 20);
    confirmMusterOrdersFromTiles(["4,5"], () => tile({ muster: flag("p1") }), "p1", 30);
    expect(labels()).toEqual(["Flag raised@4,5"]);
  });

  it("never confirms an order that was not sent, or one the server took too long on", () => {
    const state = createInitialState();
    state.me = "p1";
    const withFlag = tile({ muster: flag("p1") });
    dispatchMusterTileAction("muster_clear", withFlag, { state, sendGameMessage: vi.fn(() => false), pushFeed: vi.fn(), renderHud: vi.fn() });
    confirmMusterOrdersFromTiles(["4,5"], () => tile(), "p1");
    expectMusterConfirmation("4,5", "clear", withFlag, "p1", 0);
    confirmMusterOrdersFromTiles(["4,5"], () => tile(), "p1", MUSTER_CONFIRM_WAIT_MS + 1);
    expect(labels()).toEqual([]);
  });
});

// Six-player playtest 2026-12-29 (pt-techtree): raised a flag, its panel had closed, and no regiment ever came to it.
describe("a new flag of regiments", () => {
  const raise = (selected: { x: number; y: number }): ReturnType<typeof vi.fn> => {
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
    const state = createInitialState();
    state.me = "p1";
    state.selected = selected;
    state.tiles.set("4,5", tile());
    const deps = batchDeps(state);
    expectMusterConfirmation("4,5", "raise", tile(), "p1");
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "p1", ownershipState: "SETTLED", musterJson: JSON.stringify({ ...flag("p1"), amount: 0 }) }] }, deps);
    resetClientRegiments();
    return deps.openSingleTileActionMenu as ReturnType<typeof vi.fn>;
  };

  it("opens its panel once it stands", () => {
    expect(raise({ x: 4, y: 5 })).toHaveBeenCalledTimes(1);
  });
  it("leaves you alone when you have moved on", () => {
    expect(raise({ x: 9, y: 9 })).not.toHaveBeenCalled();
  });
});
