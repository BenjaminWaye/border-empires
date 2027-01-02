import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";
import { handleTileDeltaBatchMessage, type TileDeltaBatchHandlerDeps } from "../client-tile-delta-batch-handler/client-tile-delta-batch-handler.js";
import { createClientOptimisticStateController } from "../client-optimistic-state/client-optimistic-state.js";
import { notifyCombatResult } from "../client-network/client-combat-result-notifications.js";
import { trackMarchStrikeStart } from "./client-march-strike-flags.js";
import { newMarchTally } from "./client-march-tally.js";
import { garrisonableWon, marchSummaryFor } from "./client-march-summary.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const labels = (): string[] => pendingActionMarkers().map((m) => `${m.label}@${m.x},${m.y}`);
type Muster = NonNullable<Tile["muster"]>;
const marching: Muster = { ownerId: "p1", amount: 400, mode: "MARCH", targetX: 7, targetY: 5, updatedAt: 1 };
const flagTile = (muster: Muster): Tile => ({ x: 4, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", muster }) as Tile;
const batchDeps = (state: ReturnType<typeof createInitialState>): TileDeltaBatchHandlerDeps => ({
  state, keyFor,
  mergeIncomingTileDetail: createClientOptimisticStateController({ state, keyFor, terrainAt: () => "LAND", tileVisibilityStateAt: () => "visible" }).mergeIncomingTileDetail,
  mergeServerTileWithOptimisticState: (t) => t,
  clearRenderCaches: vi.fn(), buildMiniMapBase: vi.fn(), frontierQueueDebug: vi.fn(), clearLateFrontierAck: vi.fn(),
  currentActionCanResolveFromFrontierOwnership: () => false, currentActionCanResolveFromPostCombatTileSync: () => false,
  resolveFrontierCapture: vi.fn(), openSingleTileActionMenu: vi.fn(), renderHud: vi.fn(), requestViewRefresh: vi.fn(), pushFeed: vi.fn()
});
const notifyDeps = () => ({
  keyFor,
  combatResolutionAlert: () => ({ title: "Victory", detail: "Taken.", tone: "success" as const }),
  wasPredictedCombatAlreadyShown: () => false,
  appendFeedEntry: vi.fn(),
  showCaptureAlert: vi.fn()
});
const noContext = { targetTileBefore: undefined, originTileBefore: undefined };
const strike = (n: number, x: number, extra: Record<string, unknown> = {}) => ({
  commandId: `territory-auto:muster-march:p1:4,5:${n}`, attackType: "ATTACK", attackerWon: true, defenderOwnerId: "barbarian-1",
  origin: { x: x - 1, y: 5 }, target: { x, y: 5 }, manpowerDelta: -300, changes: [{ x, y: 5, ownerId: "p1" }], ...extra
});
const endBatch = (muster: Muster | undefined) => ({
  type: "TILE_DELTA_BATCH", commandId: "muster-march-complete:p1:4,5:99",
  tiles: [{ x: 4, y: 5, ownerId: "p1", ownershipState: "SETTLED", musterJson: muster ? JSON.stringify(muster) : "" }]
});

afterEach(() => resetActionMarkers());

describe("a march's result", () => {
  // Regression (Run 7, pt-predator/pt-warlord): every strike of a march is quiet, so a won march ended on
  // "Reached (x, y)" in the tracker with no result. Its totals now report once when it ends.
  it("announces a march that won two tiles once it reaches its target", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    const deps = notifyDeps();
    notifyCombatResult(state, strike(1, 5), noContext, "4,5", deps);
    notifyCombatResult(state, strike(2, 6), noContext, "4,5", deps);
    notifyCombatResult(state, strike(2, 6), noContext, "4,5", deps); // a resend counts once
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
    resetActionMarkers();
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD", awaitingOrders: { at: 99, x: 7, y: 5 } }), batchDeps(state));
    expect(labels()).toEqual(["March: +2 tiles, −600 MP · +2 score once garrisoned@7,5"]);
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (7, 5). +2 tiles · −600 manpower · +2 score once garrisoned", severity: "success" });
    expect(state.feed[0]?.feedOnly).toBeUndefined();
    // Good news stays off the card (owner, 2026-11-27).
    expect(state.captureAlert).toBeUndefined();
  });

  // Six-player playtest 2027-01-06 (pt-oldphone): "your regiments lost 60" on the banner, "−160 MP" under it.
  it("leaves the cost of an army's prize to the battle banner", () => {
    const tally = { ...newMarchTally(7, 5), won: 2, manpowerSpent: 160, strikeIds: new Set(["a"]), prizes: new Map([["7,5", "Camp taken · +35 coin"]]) };
    const flag = { x: 4, y: 5, targetX: 7, targetY: 5, stoppedAt: undefined, reachedAt: undefined, tileOwnerBefore: "p1", army: true };
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
    expect(marchSummaryFor(flag, tally, "reached").label).toBe("Camp taken · +35 coin · +2 tiles");
    resetClientRegiments();
    expect(marchSummaryFor(flag, tally, "reached").label).toBe("Camp taken · +35 coin · +2 tiles, −160 MP");
  });

  // Regression (fast playtest run 9, pt-predator): the march's marker replaced "Camp taken · +35 coin" on the camp's
  // own tile, so a first victory read "March: +7 tiles, −285 MP".
  it("leads with the camp it took, and keeps the prize when the tile update beat the result", () => {
    for (const before of ["result first", "tile first"]) {
      resetActionMarkers();
      const state = createInitialState();
      state.me = "p1";
      state.tiles.set("4,5", flagTile(marching));
      const camp = { x: 7, y: 5, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile;
      notifyCombatResult(state, strike(1, 5), noContext, "4,5", notifyDeps());
      state.tiles.set("7,5", camp);
      trackMarchStrikeStart(state, { ...strike(2, 7), musterOrigin: { x: 4, y: 5 } });
      const targetTileBefore = before === "tile first" ? ({ ...camp, ownerId: "p1" } as Tile) : camp;
      notifyCombatResult(state, strike(2, 7, { pillagedGold: 35 }), { ...noContext, targetTileBefore }, "4,5", notifyDeps());
      handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD", awaitingOrders: { at: 99, x: 7, y: 5 } }), batchDeps(state));
      const marker = pendingActionMarkers().find((m) => m.x === 7);
      expect([before, marker?.label, marker?.win]).toEqual([before, "Camp taken · +35 coin · +2 tiles, −600 MP", true]);
    }
  });

  it("puts a march that stopped short on the warn card, naming the target it missed", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile({ ...marching, marchStopped: { x: 1, y: 1, at: 5 } }));
    notifyCombatResult(state, strike(1, 5), noContext, "4,5", notifyDeps());
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD", marchStopped: { x: 7, y: 5, at: 99 } }), batchDeps(state));
    expect(state.captureAlert).toMatchObject({ title: "March stopped short", detail: "Couldn't reach (7, 5). +1 tile · −300 manpower · +1 score once garrisoned", tone: "warn" });
  });

  it("ignores stale end stamps an earlier march left on the flag, and gives no numbers it never saw", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile({ ...marching, marchStopped: { x: 1, y: 1, at: 5 } }));
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD", marchStopped: { x: 1, y: 1, at: 5 }, awaitingOrders: { at: 99, x: 7, y: 5 } }), batchDeps(state));
    // No strikes seen (a reload or a missed connection): no "+0 tiles · −0 manpower".
    expect(state.feed[0]).toMatchObject({ title: "March complete", text: "Took (7, 5)." });
    expect(labels()).toEqual(["March reached@7,5"]);
  });

  it("reports a flag lost to the enemy as bad news", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "enemy", ownershipState: "FRONTIER", musterJson: "" }] }, batchDeps(state));
    expect(state.captureAlert).toMatchObject({ title: "Lost your flag at (4, 5)", detail: "Its march on (7, 5) is over.", tone: "warn" });
  });

  // Six-player playtest 2027-01-01 (pt-grandparent): "+4 tiles, +4 score" in gold covered "Army destroyed".
  it("leaves an army lost with its flag to the army's own notice, and keeps the feed line", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile({ ...marching, regiments: [{ id: "a", strength: 100 }] } as never));
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "enemy", ownershipState: "FRONTIER", musterJson: "" }] }, batchDeps(state));
    expect(state.captureAlert).toBeUndefined();
    expect(state.feed[0]).toMatchObject({ title: "Lost your flag at (4, 5)" });
  });

  it("reports the flag lost when the capture's update leaves the flag field out", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [{ x: 4, y: 5, ownerId: "enemy", ownershipState: "FRONTIER" }] }, batchDeps(state));
    expect(state.captureAlert).toMatchObject({ title: "Lost your flag at (4, 5)" });
  });

  it("credits no tile for a won result whose changes hand this player none", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    notifyCombatResult(state, strike(1, 5, { changes: [{ x: 5, y: 5, ownerId: "enemy" }] }), noContext, "4,5", notifyDeps());
    notifyCombatResult(state, strike(2, 6, { changes: undefined }), noContext, "4,5", notifyDeps());
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD", awaitingOrders: { at: 99, x: 7, y: 5 } }), batchDeps(state));
    expect(state.feed[0]).toMatchObject({ text: "Took (7, 5). +1 tile · −600 manpower · +1 score once garrisoned" });
  });

  it("says nothing for a march cancelled before it struck", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD" }), batchDeps(state));
    expect(state.feed).toHaveLength(0);
    expect(labels()).toEqual([]);
  });

  it("does not tally Clear nearby or ADVANCE strikes", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    notifyCombatResult(state, strike(1, 5, { commandId: "territory-auto:muster-advance:p1:4,5:1" }), noContext, "4,5", notifyDeps());
    handleTileDeltaBatchMessage(endBatch({ ...marching, mode: "HOLD" }), batchDeps(state));
    expect(state.feed).toHaveLength(0);
  });

  it("lets a lost AFC's card win over a march's, and shows one card for several bad marches", () => {
    const state = createInitialState();
    state.me = "p1";
    state.tiles.set("4,5", flagTile(marching));
    state.tiles.set("4,9", { ...flagTile({ ...marching, targetY: 9 }), y: 9 } as Tile);
    const stop = (y: number, targetY: number) => ({ x: 4, y, ownerId: "p1", ownershipState: "SETTLED", musterJson: JSON.stringify({ ...marching, targetY, mode: "HOLD", marchStopped: { x: 7, y: targetY, at: 99 } }) });
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [stop(5, 5), stop(9, 9)] }, batchDeps(state));
    expect(state.captureAlert).toMatchObject({ title: "March stopped short (+1 more)", tone: "warn" });
    expect(state.feed.filter((entry) => entry.title === "March stopped short")).toHaveLength(2);

    const withAfc = createInitialState();
    withAfc.me = "p1";
    withAfc.tiles.set("4,5", flagTile(marching));
    withAfc.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", afc: { ownerId: "p1", status: "active" } } as Tile);
    handleTileDeltaBatchMessage({ type: "TILE_DELTA_BATCH", tiles: [stop(5, 5), { x: 1, y: 1, ownerId: "enemy", ownershipState: "FRONTIER", afcJson: "" }] }, batchDeps(withAfc));
    expect(withAfc.captureAlert).toMatchObject({ title: "Lost your AFC at (1, 1)", tone: "error" });
  });

  it("counts towns and AFCs taken and tiles lost", () => {
    const summary = marchSummaryFor(
      { x: 4, y: 5, targetX: 7, targetY: 5, stoppedAt: undefined, reachedAt: undefined, tileOwnerBefore: "p1" },
      { targetX: 7, targetY: 5, won: 3, lost: 1, manpowerSpent: 613.4, towns: 1, afcs: 1, flagLost: false, strikeIds: new Set(["a"]) },
      "reached"
    );
    expect(summary).toMatchObject({ detail: "Took (7, 5). +3 tiles · 1 town taken · 1 AFC taken · 1 tile lost · −613 manpower · +2 score once garrisoned", tone: "warn" });
  });

  // Fast playtest run 5 (pt-warlord): "+12 score once garrisoned" over land inside a rival's reach, which can't be.
  it("promises score only for tiles no rival's reach still holds", () => {
    const state = createInitialState();
    state.me = "p1";
    const won = (x: number, reachOwnerId?: string, extra: Partial<Tile> = {}): void =>
      void state.tiles.set(keyFor(x, 5), { x, y: 5, terrain: "LAND", ownerId: "p1", ownershipState: "FRONTIER", ...(reachOwnerId ? { reachOwnerId } : {}), ...extra } as Tile);
    won(5, "enemy");
    won(6);
    won(7, "enemy", { town: { populationTier: "TOWN" } as NonNullable<Tile["town"]> });
    const tally = { targetX: 7, targetY: 5, won: 3, wonKeys: new Set(["5,5", "6,5", "7,5"]), lost: 0, manpowerSpent: 30, towns: 0, afcs: 0, flagLost: false, strikeIds: new Set(["a"]) };
    expect(garrisonableWon(state, tally)).toBe(2);
    const flag = { x: 4, y: 5, targetX: 7, targetY: 5, stoppedAt: undefined, reachedAt: undefined, tileOwnerBefore: "p1" };
    expect(marchSummaryFor(flag, tally, "reached", 2).detail).toContain("+2 score once garrisoned");
    expect(marchSummaryFor(flag, tally, "reached", 0).detail).not.toContain("score");
  });
});
