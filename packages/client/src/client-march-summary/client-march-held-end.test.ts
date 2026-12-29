import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { handleTileDeltaBatchMessage, type TileDeltaBatchHandlerDeps } from "../client-tile-delta-batch-handler/client-tile-delta-batch-handler.js";
import { createClientOptimisticStateController } from "../client-optimistic-state/client-optimistic-state.js";
import { notifyCombatResult } from "../client-network/client-combat-result-notifications.js";
import { handleMusterAdvanceCombatStart } from "../client-siege-tracking/client-siege-tracking.js";
import { MARCH_END_HOLD_MS } from "./client-march-held-end.js";
import { resetMarchTracking } from "./client-march-tally.js";

// Capturing a town opens its overlay, which needs a page.
vi.mock("../client-town-capture/client-town-capture.js", async (original) => ({ ...(await original<object>()), showTownCaptureOverlay: vi.fn() }));

// Results arrive on the control socket and tile updates on the bulk one, in no fixed order. When the update that
// ended a march came first, the summary missed its last strike.
const NOW = 1_800_000_000_000;
/** The server's clock runs an hour ahead of this device. */
const SERVER_NOW = NOW + 3_600_000;
const keyFor = (x: number, y: number): string => `${x},${y}`;
type Muster = NonNullable<Tile["muster"]>;
const marching: Muster = { ownerId: "p1", amount: 400, mode: "MARCH", targetX: 6, targetY: 5, updatedAt: 1 };
const reached: Muster = { ...marching, mode: "HOLD", awaitingOrders: { at: 99, x: 6, y: 5 } };
const id = (n: number): string => `territory-auto:muster-march:p1:6,5:${n}`;

const setup = () => {
  const state = createInitialState();
  state.me = "p1";
  state.tiles.set("4,5", { x: 4, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", muster: marching } as Tile);
  state.tiles.set("6,5", { x: 6, y: 5, terrain: "LAND", ownerId: "enemy", ownershipState: "SETTLED", town: { name: "Aelwatch" } } as Tile);
  const renderHud = vi.fn();
  const deps: TileDeltaBatchHandlerDeps = {
    state, keyFor,
    mergeIncomingTileDetail: createClientOptimisticStateController({ state, keyFor, terrainAt: () => "LAND", tileVisibilityStateAt: () => "visible" }).mergeIncomingTileDetail,
    mergeServerTileWithOptimisticState: (t) => t,
    clearRenderCaches: vi.fn(), buildMiniMapBase: vi.fn(), frontierQueueDebug: vi.fn(), clearLateFrontierAck: vi.fn(),
    currentActionCanResolveFromFrontierOwnership: () => false, currentActionCanResolveFromPostCombatTileSync: () => false,
    resolveFrontierCapture: vi.fn(), openSingleTileActionMenu: vi.fn(), renderHud, requestViewRefresh: vi.fn(), pushFeed: vi.fn()
  };
  const start = (n: number, dueInMs: number, extra: Record<string, unknown> = {}) => handleMusterAdvanceCombatStart(state, keyFor, {
    type: "COMBAT_START", commandId: id(n), origin: { x: 5, y: 5 }, target: { x: 6, y: 5 }, musterOrigin: { x: 4, y: 5 },
    serverNow: SERVER_NOW, resolvesAt: SERVER_NOW + dueInMs, ...extra
  });
  const result = (n: number, extra: Record<string, unknown> = {}) => {
    const target = state.tiles.get("6,5");
    return notifyCombatResult(state, {
      commandId: id(n), attackType: "ATTACK", attackerWon: true, defenderOwnerId: "enemy", origin: { x: 5, y: 5 }, target: { x: 6, y: 5 },
      manpowerDelta: -300, changes: [{ x: 6, y: 5, ownerId: "p1" }], ...extra
    }, { targetTileBefore: target, originTileBefore: undefined }, undefined, {
      keyFor, combatResolutionAlert: () => ({ title: "Victory", detail: "Taken.", tone: "success" as const }),
      wasPredictedCombatAlreadyShown: () => false, appendFeedEntry: vi.fn(), showCaptureAlert: vi.fn()
    });
  };
  const tiles = (...updates: Record<string, unknown>[]) => handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: updates }, deps);
  return { state, renderHud, start, result, tiles };
};
const captured = { x: 6, y: 5, ownerId: "p1", ownershipState: "FRONTIER" };
const flagWith = (muster: Muster | undefined, ownerId = "p1") => ({ x: 4, y: 5, ownerId, ownershipState: "SETTLED", musterJson: muster ? JSON.stringify(muster) : "" });
const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); resetActionMarkers(); });

describe("a march whose end overtakes its last strike's result", () => {
  it("waits for the result, then counts its tile, manpower and town", () => {
    const { state, start, result, tiles } = setup();
    start(1, 500);
    vi.advanceTimersByTime(600);
    tiles(captured, flagWith(reached));
    expect(state.feed).toHaveLength(0);
    result(1);
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (6, 5). +1 tile · 1 town taken · −300 manpower · +1 score once garrisoned" });
    expect(labels()).toEqual(["March: +1 tile, −300 MP · +1 score once garrisoned@6,5"]);
    vi.advanceTimersByTime(MARCH_END_HOLD_MS);
    expect(state.feed).toHaveLength(1);
  });

  it("counts a captured town when only its tile update came first", () => {
    const { state, start, result, tiles } = setup();
    start(1, 0);
    tiles(captured);
    result(1);
    tiles(flagWith(reached));
    expect(state.feed[0]).toMatchObject({ text: "Took (6, 5). +1 tile · 1 town taken · −300 manpower · +1 score once garrisoned" });
  });

  it("counts the tile lost when the flag's capture came first", () => {
    const { state, start, result, tiles } = setup();
    // No travel time: the start names no flag, and the strike launches from the flag tile.
    start(1, 0, { origin: { x: 4, y: 5 }, musterOrigin: undefined });
    tiles(flagWith(undefined, "enemy"));
    expect(state.captureAlert).toBeUndefined();
    result(1, { attackerWon: false, origin: { x: 4, y: 5 }, changes: [{ x: 4, y: 5, ownerId: "enemy" }] });
    expect(state.captureAlert).toMatchObject({ title: "Lost your flag at (4, 5)", detail: "Its march on (6, 5) is over. +0 tiles · 1 tile lost · −300 manpower" });
  });

  it("reports without the result, and redraws, when it never comes", async () => {
    const { state, renderHud, start, tiles } = setup();
    start(1, 0);
    tiles(flagWith(reached));
    renderHud.mockClear();
    vi.advanceTimersByTime(MARCH_END_HOLD_MS);
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (6, 5)." });
    await Promise.resolve();
    expect(renderHud).toHaveBeenCalledOnce();
  });

  it("drops a result that comes after the wait instead of crediting the flag's next march", () => {
    const { state, start, result, tiles } = setup();
    const next = { ...marching, targetX: 9 };
    start(1, 0);
    tiles(flagWith(reached));
    tiles(flagWith(next));
    vi.advanceTimersByTime(MARCH_END_HOLD_MS);
    result(1);
    tiles(flagWith({ ...next, mode: "HOLD", awaitingOrders: { at: 200, x: 9, y: 5 } }));
    expect(state.feed.map((entry) => entry.text)).toEqual(expect.arrayContaining(["Took (6, 5).", "Took (9, 5)."]));
  });

  it("holds only the march that sent the strike", () => {
    const { state, start, tiles } = setup();
    start(1, 0);
    tiles(flagWith(reached));
    tiles(flagWith({ ...marching, targetX: 9 }));
    tiles(flagWith({ ...marching, targetX: 9, mode: "HOLD", awaitingOrders: { at: 200, x: 9, y: 5 } }));
    expect(state.feed.map((entry) => entry.text)).toEqual(["Took (9, 5)."]);
  });

  it("announces nothing after a season reset", () => {
    const { state, start, tiles } = setup();
    start(1, 0);
    tiles(flagWith(reached));
    resetMarchTracking(state);
    vi.advanceTimersByTime(MARCH_END_HOLD_MS);
    expect(state.feed).toHaveLength(0);
  });

  it("doesn't wait for a strike that isn't due, or one the server dropped long ago", () => {
    const { state, start, tiles } = setup();
    start(1, 60_000);
    start(2, -60_000);
    tiles(flagWith(reached));
    expect(state.feed[0]).toMatchObject({ title: "March complete" });
  });

  it("keeps a late result out of the flag's next march", () => {
    const { state, start, result, tiles } = setup();
    start(1, 0);
    tiles(flagWith(reached));
    tiles(flagWith({ ...marching, targetX: 9 }));
    result(1);
    expect(state.feed[0]).toMatchObject({ text: "Took (6, 5). +1 tile · 1 town taken · −300 manpower · +1 score once garrisoned" });
    tiles(flagWith({ ...marching, targetX: 9, mode: "HOLD", awaitingOrders: { at: 200, x: 9, y: 5 } }));
    expect(state.feed.map((entry) => entry.text)).toContain("Took (9, 5).");
  });
});
