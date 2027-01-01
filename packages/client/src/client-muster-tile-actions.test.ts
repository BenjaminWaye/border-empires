import { describe, expect, it, vi } from "vitest";
import { MUSTER_ATTACK_COST, MUSTER_FLAG_BASE_CAP_FLOOR, REGIMENTS_MESSAGE_TYPE, musterFlagCap } from "@border-empires/shared";
import { buildMusterActions, musterStagedAndCap, dispatchMusterTileAction } from "./client-muster-tile-actions.js";
import { orderMarks } from "./client-muster-orders/client-muster-order-marks.js";
import { phonePanelShiftTiles } from "./client-muster-orders/client-muster-orders-flow.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments/client-regiments-state.js";
import { createInitialState } from "./client-state/client-state.js";
import { markMusterUnlocked } from "./client-muster-unlock/client-muster-unlock-storage.js";
import { musterCommitPresetAmount } from "./client-muster-commit-tab/client-muster-commit-tab.js";
import type { MusterOrderChoiceMade, MusterOrdersSheetOptions } from "./client-muster-orders/client-muster-orders-sheet.js";
import type { Tile } from "./client-types.js";

const stubWindowStorage = (): Map<string, string> => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    }
  });
  return storage;
};

const ownTile = (overrides: Partial<Tile> = {}): Tile => ({
  x: 3,
  y: 3,
  terrain: "LAND",
  ownerId: "me",
  ...overrides
});

// A manpowerCap where 10% (100) is under MUSTER_FLAG_BASE_CAP_FLOOR (150), so
// the floor is the binding term for a default flag — keeps cap math legible.
const MANPOWER_CAP = 1_000;

describe("buildMusterActions", () => {
  // Fast playtest run 3, pt-predator: the 2-flag limit was only told after the whole confirm sheet.
  it("says the flags are full before the confirm sheet", () => {
    stubWindowStorage();
    const state = { ...createInitialState(), me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, bridgeDebugSeasonId: "season-1", tiles: new Map<string, Tile>([["9,9", ownTile({ x: 9, y: 9, muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: 0 } as never })]]) };
    markMusterUnlocked("a@example.com", "season-1");
    const row = (limit: number) => buildMusterActions(ownTile(), { ...state, musterFlagLimit: limit }).find((a) => a.id === "muster_hold");
    if (!row(2)) throw new Error("no muster row");
    expect(row(1)).toMatchObject({ disabled: true, disabledReason: "Muster flags full (1/1)" });
    expect(row(2)?.disabled).toBeFalsy();
  });

  it("returns nothing for a tile the player doesn't own", () => {
    stubWindowStorage();
    expect(buildMusterActions(ownTile({ ownerId: "rival" }), { me: "me", authEmail: "", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" })).toEqual([]);
  });

  it("hides the muster option on an un-mustered tile before the player has met a rival empire", () => {
    stubWindowStorage();
    expect(buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" })).toEqual([]);
  });

  it("offers Stage Muster once mustering has been unlocked this season", async () => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("a@example.com", "season-1");
    const actions = buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" });
    expect(actions.map((a) => a.id)).toEqual(["muster_hold"]);
  });

  it("re-hides Stage Muster once the season rolls over, even if unlocked last season", async () => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("a@example.com", "season-1");
    const actions = buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-2" });
    expect(actions).toEqual([]);
  });

  const flagState = { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" };

  it("still shows the flag's controls for an existing flag even if never explicitly unlocked", () => {
    stubWindowStorage();
    const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }), flagState);
    expect(actions.map((a) => a.id)).toEqual(["muster_march", "muster_orders", "muster_clear"]);
  });

  it("gathers every control of your own flag behind the Flag menu", () => {
    stubWindowStorage();
    for (const mode of ["HOLD", "ADVANCE", "MARCH"] as const) {
      const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode, targetX: 5, targetY: 5, updatedAt: 0 } }), flagState);
      expect(actions.every((a) => a.flagMenu)).toBe(true);
    }
  });

  it("offers Attack… and Orders on a holding or advancing flag, with no separate mode toggles", () => {
    stubWindowStorage();
    for (const mode of ["HOLD", "ADVANCE"] as const) {
      const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode, updatedAt: 0 } }), flagState);
      expect(actions.map((a) => a.label)).toEqual(["Attack…", "Orders", "Disband Flag"]);
      expect(actions.map((a) => a.id)).not.toContain("muster_advance");
    }
  });

  it("offers Change Target on a marching flag; stopping the march is a Hold order", () => {
    stubWindowStorage();
    const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode: "MARCH", targetX: 5, targetY: 5, updatedAt: 0 } }), flagState);
    expect(actions.map((a) => a.id)).toEqual(["muster_march", "muster_orders", "muster_clear"]);
    expect(actions[0]?.label).toBe("Change Target…");
    expect(actions[1]?.cost).toBe("March");
  });

  it("names the flag's current order on Orders and its staged manpower in the status", () => {
    stubWindowStorage();
    const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }), flagState);
    const orders = actions.find((a) => a.id === "muster_orders");
    expect(orders?.cost).toBe("Stay");
    expect(orders?.detail).toContain(`40/${musterFlagCap(MANPOWER_CAP, 0)}`);
  });

  it("lets the default cap grow past MUSTER_FLAG_BASE_CAP_FLOOR once 10% of the manpower cap exceeds it", () => {
    stubWindowStorage();
    expect(musterFlagCap(MANPOWER_CAP, 0)).toBe(MUSTER_FLAG_BASE_CAP_FLOOR); // 10% of 1000 is only 100, so the floor wins
    const actions = buildMusterActions(ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }), { ...flagState, manpowerCap: 10_000, manpower: 10_000 });
    expect(actions.find((a) => a.id === "muster_orders")?.detail).toContain("40/1000");
  });

  // Review of the flag-orders PR: plain Clear nearby and marches don't grow themselves, so they keep Grow Flag.
  it("offers Grow Flag to a flag without orders that skips a target, but not to one on orders (it grows itself)", () => {
    stubWindowStorage();
    const skipping = { ownerId: "me", amount: 40, mode: "ADVANCE" as const, updatedAt: 0, unfundableTarget: { x: 6, y: 3, required: 300 } };
    expect(buildMusterActions(ownTile({ muster: skipping }), flagState).some((a) => a.id === "muster_expand_cap")).toBe(true);
    expect(buildMusterActions(ownTile({ muster: { ...skipping, focus: "TOWNS" as const } }), flagState).some((a) => a.id === "muster_expand_cap")).toBe(false);
    // Held back by its spending limit, a bigger cap changes nothing.
    expect(buildMusterActions(ownTile({ muster: { ...skipping, spendCap: 100 } }), flagState).some((a) => a.id === "muster_expand_cap")).toBe(false);
  });

  // Review of the flag-orders PR: the fill prediction ran toward the flag's cap, past its spending limit.
  it("predicts a limited flag filling only to its spending limit", () => {
    stubWindowStorage();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(1_000_000);
      const limited = ownTile({ muster: { ownerId: "me", amount: 10, mode: "HOLD" as const, updatedAt: 1, ratePerMin: 600, spendCap: 20 } });
      const state = { ...flagState, musterAmountRateByTile: new Map() };
      musterStagedAndCap(limited, state);
      vi.setSystemTime(1_000_000 + 60_000);
      expect(musterStagedAndCap(limited, state)?.staged).toBe(20);
      // A limit lowered below what the flag already holds doesn't hide that manpower.
      const over = ownTile({ muster: { ownerId: "me", amount: 120, mode: "HOLD" as const, updatedAt: 2, spendCap: 20 } });
      expect(musterStagedAndCap(over, { ...flagState, musterAmountRateByTile: new Map() })?.staged).toBe(120);
    } finally {
      vi.useRealTimers();
    }
  });

  it("offers cancelling a parked attack on its flag, since the badge has no button", () => {
    stubWindowStorage();
    const flag = ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } });
    expect(buildMusterActions(flag, flagState).some((a) => a.id === "muster_cancel_queued_attack")).toBe(false);

    const parked = [{ targetX: 4, targetY: 3, fromX: 3, fromY: 3, musterTileKey: "3,3" }];
    const cancel = buildMusterActions(flag, { ...flagState, pendingMusterAttacks: parked }).find((a) => a.id === "muster_cancel_queued_attack");
    expect(cancel?.label).toBe("Cancel Attack on (4, 3)");
    expect(cancel?.flagMenu).toBe(true);
  });
});

describe("dispatchMusterTileAction muster_cancel_queued_attack", () => {
  it("drops only this flag's parked attacks and stops the fast muster watch once none are left", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [
      { targetX: 4, targetY: 3, fromX: 3, fromY: 3, musterTileKey: "3,3" },
      { targetX: 9, targetY: 9, fromX: 8, fromY: 8, musterTileKey: "8,8" }
    ];
    const sendGameMessage = vi.fn(() => true);
    const deps = { state, sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn() };

    state.attackCommitByTargetKey.set("4,3", { commitManpower: 600, setAt: Date.now() });
    expect(dispatchMusterTileAction("muster_cancel_queued_attack", ownTile(), deps)).toBe(true);
    // A cancelled attack's chosen effort mustn't ride along on a later attack on that tile.
    expect(state.attackCommitByTargetKey.has("4,3")).toBe(false);
    expect(state.pendingMusterAttacks.map((e) => e.musterTileKey)).toEqual(["8,8"]);
    expect(sendGameMessage).not.toHaveBeenCalled();

    dispatchMusterTileAction("muster_cancel_queued_attack", ownTile({ x: 8, y: 8 }), deps);
    expect(state.pendingMusterAttacks).toEqual([]);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "UNWATCH_MUSTER" });
  });
});

// Six-player playtest 2027-01-07 (pt-oldphone): "First Muster Flag Placed!" came 90 seconds after the flag, the army already marching.
describe("the first flag's tip", () => {
  const raise = (): string[] => {
    const state = createInitialState();
    dispatchMusterTileAction("muster_hold", ownTile({ muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: 0 } }), { state, sendGameMessage: vi.fn(() => true), pushFeed: vi.fn(), renderHud: vi.fn() });
    return state.discoveryTipQueue;
  };

  it("is not shown for a flag of regiments, which opens on its own Train and Call rows", () => {
    stubWindowStorage();
    expect(raise()).toEqual(["FIRST_MUSTER"]);
    stubWindowStorage();
    applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] });
    expect(raise()).toEqual([]);
    resetClientRegiments();
  });
});

describe("dispatchMusterTileAction muster_orders", () => {
  const setup = (mode: "HOLD" | "ADVANCE" | "MARCH" = "HOLD") => {
    const state = createInitialState();
    state.me = "me";
    const flag = ownTile({ muster: { ownerId: "me", amount: 40, mode, targetX: 5, targetY: 3, updatedAt: 0 } });
    state.tiles.set("3,3", flag);
    state.tiles.set("5,3", { x: 5, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" });
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND" });
    const sendGameMessage = vi.fn(() => true);
    const sheets: Array<{ onConfirm: () => void }> = [];
    const orders: MusterOrdersSheetOptions[] = [];
    const deps = {
      state, sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn(),
      showSupplyTradeSheet: (options: { onConfirm: () => void }) => { sheets.push(options); return true; },
      showOrdersSheet: (options: MusterOrdersSheetOptions) => { orders.push(options); return true; }
    };
    // Picks an order on the panel and presses Set orders.
    const choose = (choice: MusterOrderChoiceMade): void => orders.at(-1)!.onConfirm(choice);
    return { state, sendGameMessage, sheets, orders, choose, deps, flag };
  };

  it("opens the Orders sheet on the flag's current mode", () => {
    const { orders, deps, flag, sendGameMessage } = setup("ADVANCE");
    expect(dispatchMusterTileAction("muster_orders", flag, deps)).toBe(true);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ x: 3, y: 3, mode: "ADVANCE" });
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("sends ADVANCE with the chosen effort when there's no trade partner in reach", () => {
    const { choose, sheets, deps, flag, sendGameMessage } = setup();
    dispatchMusterTileAction("muster_orders", flag, deps);
    choose({ order: "advance", commitManpower: musterCommitPresetAmount("double", MUSTER_ATTACK_COST), houseId: undefined, spendCap: 0 });
    expect(sheets).toHaveLength(0);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 3, y: 3, mode: "ADVANCE", focus: "NONE", commitManpower: musterCommitPresetAmount("double", MUSTER_ATTACK_COST), spendCap: 0 });
  });

  it("confirms ending supply trades first when a trade partner is in the flag's reach", () => {
    const { state, choose, sheets, deps, flag, sendGameMessage } = setup();
    state.resourceTradeAgreements = [{ id: "t", proposerId: "rival", targetId: "me", proposerGives: { FOOD: 1 }, targetGives: {}, startedAt: 1, fulfilled: true }];
    dispatchMusterTileAction("muster_orders", flag, deps);
    choose({ order: "advance", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sheets).toHaveLength(1);
    expect(sendGameMessage).not.toHaveBeenCalled();
    sheets[0]!.onConfirm();
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", x: 3, y: 3, mode: "ADVANCE" }));
  });

  it("Hold the border stops a march and holds with the BORDER order, without a supply-trade confirm", () => {
    const marching = setup("MARCH");
    dispatchMusterTileAction("muster_orders", marching.flag, marching.deps);
    marching.choose({ order: "hold", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 300 });
    expect(marching.sheets).toHaveLength(0);
    expect(marching.sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 3, y: 3, mode: "HOLD", focus: "BORDER", commitManpower: MUSTER_ATTACK_COST, spendCap: 300 });
  });

  // Review of the flag-orders PR: there was no passive Hold left, so Set orders on a staging flag made it attack.
  it("Stay keeps a flag passive: plain HOLD with no order", () => {
    const { orders, deps, flag, sendGameMessage } = setup();
    dispatchMusterTileAction("muster_orders", flag, deps);
    orders[0]!.onConfirm({ order: "stay", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 3, y: 3, mode: "HOLD", focus: "NONE", spendCap: 0 });
  });

  it("Take towns and Inflict losses send ADVANCE with their order, and the House", () => {
    const { choose, deps, flag, sendGameMessage } = setup();
    dispatchMusterTileAction("muster_orders", flag, deps);
    choose({ order: "towns", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sendGameMessage).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "ADVANCE", focus: "TOWNS" }));
    choose({ order: "losses", commitManpower: MUSTER_ATTACK_COST, houseId: "rival", spendCap: 0 });
    expect(sendGameMessage).toHaveBeenLastCalledWith(expect.objectContaining({ mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "rival" }));
  });

  // Review of #3231: a sheet left open after the flag was disbanded sent SET_MUSTER and staged a new flag.
  it("sends nothing when the flag is gone by the time Set orders is pressed", () => {
    const { state, orders, deps, flag, sendGameMessage } = setup("MARCH");
    dispatchMusterTileAction("muster_orders", flag, deps);
    state.tiles.set("3,3", (({ muster: _gone, ...rest }) => rest)(flag));
    orders[0]!.onConfirm({ order: "hold", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    orders[0]!.onConfirm({ order: "advance", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sendGameMessage).not.toHaveBeenCalled();
  });

  it("clears the map marks when the flag is lost while the panel is open", () => {
    const { state, orders, deps, flag, sendGameMessage } = setup();
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    dispatchMusterTileAction("muster_orders", flag, deps);
    orders[0]!.onPreview?.("advance", undefined);
    state.tiles.set("3,3", (({ muster: _gone, ...rest }) => rest)(flag));
    orders[0]!.onConfirm({ order: "advance", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(state.orderPreview).toBeUndefined();
  });

  // Owner 2026-12-09, after "I expected to see a preview of the orders effect on the map": one panel that marks
  // the order's targets on the map as you pick, instead of a separate confirm step.
  it("brings the flag into view and marks the picked order's targets on the map as you pick", () => {
    const { state, orders, deps, flag, sendGameMessage } = setup();
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    dispatchMusterTileAction("muster_orders", flag, deps);
    expect(state.camX).toBe(3);
    expect(state.camY).toBe(3 + phonePanelShiftTiles(state.zoom));
    expect(orders[0]!.onPreview?.("advance", undefined)).toMatch(/^Marked: /);
    expect(state.orderPreview).toMatchObject({ from: { x: 3, y: 3 }, tiles: [{ x: 4, y: 3 }] });
    expect(state.orderPreview?.until).toBeUndefined();
    expect(sendGameMessage).not.toHaveBeenCalled();
    orders[0]!.onPreview?.(undefined, undefined);
    expect(state.orderPreview).toBeUndefined();
  });

  it("sends at once from Set orders, and keeps the marks a few seconds after", () => {
    const { state, choose, deps, flag, sendGameMessage } = setup();
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    dispatchMusterTileAction("muster_orders", flag, deps);
    choose({ order: "advance", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", mode: "ADVANCE" }));
    expect(state.orderPreview?.until).toBeGreaterThan(Date.now());
  });

  it("keeps the marks only briefly when ending supply trades is declined", () => {
    const { state, choose, sheets, deps, flag, sendGameMessage } = setup();
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    state.resourceTradeAgreements = [{ id: "t", proposerId: "rival", targetId: "me", proposerGives: { FOOD: 1 }, targetGives: {}, startedAt: 1, fulfilled: true }];
    dispatchMusterTileAction("muster_orders", flag, deps);
    choose({ order: "advance", commitManpower: MUSTER_ATTACK_COST, houseId: undefined, spendCap: 0 });
    expect(sheets).toHaveLength(1);
    expect(sendGameMessage).not.toHaveBeenCalled();
    expect(state.orderPreview?.until).toBeLessThanOrEqual(Date.now() + 8_000);
  });

  // Review of the panel rework: a pick that marks nothing showed the flag's current orders' marks instead.
  it("marks nothing for a pick with no targets, not the flag's current orders", () => {
    const { state, orders, deps, flag } = setup("ADVANCE");
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    state.selected = { x: 3, y: 3 };
    dispatchMusterTileAction("muster_orders", flag, deps);
    orders[0]!.onPreview?.("stay", undefined);
    expect(orderMarks(state, Date.now()).targets).toEqual([]);
  });

  it("re-reads the marks when the tiles change while the panel is open", () => {
    const { state, orders, deps, flag } = setup();
    dispatchMusterTileAction("muster_orders", flag, deps);
    orders[0]!.onPreview?.("advance", undefined);
    expect(orderMarks(state, Date.now()).targets).toEqual([]);
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "FRONTIER" });
    state.tilesRevision += 1;
    expect(orderMarks(state, Date.now()).targets).toEqual([{ x: 4, y: 3 }]);
  });

  // 2026-11-26 playtest: "Hunt Planetary Defense" (a plain Advance on the server since the camps) attacked a human.
  it("never offers Hunt Planetary Defense on a flag, held or advancing", () => {
    stubWindowStorage();
    for (const mode of ["HOLD", "ADVANCE"] as const) {
      const actions = buildMusterActions(
        ownTile({ muster: { ownerId: "me", amount: 40, mode, updatedAt: 0, hunt: true } }),
        { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
      );
      expect(actions.map((a) => a.label)).not.toContain("Hunt Planetary Defense");
    }
  });
});


describe("buildMusterActions on an ally's land", () => {
  const state = (tiles: Tile[], allies: string[]) => ({
    me: "me", allies, authEmail: "ally@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(),
    pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], bridgeDebugSeasonId: "season-1",
    tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]))
  });
  const unlock = async (): Promise<void> => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("ally@example.com", "season-1");
  };

  it("offers Stage Muster on allied land connected to the player's own", async () => {
    await unlock();
    // Own land anchors the flag only as a supply terminal (settled land or a frontier dock).
    const mine = ownTile({ x: 3, y: 3, ownershipState: "SETTLED" });
    const bridge = ownTile({ x: 4, y: 3, ownerId: "ally" });
    const target = ownTile({ x: 5, y: 4, ownerId: "ally" });
    expect(buildMusterActions(target, state([mine, bridge, target], ["ally"])).map((a) => a.id)).toEqual(["muster_hold"]);
  });

  it("offers nothing on allied land cut off from the player's own", async () => {
    await unlock();
    const mine = ownTile({ x: 3, y: 3 });
    const target = ownTile({ x: 6, y: 3, ownerId: "ally" });
    expect(buildMusterActions(target, state([mine, { x: 4, y: 3, terrain: "SEA" }, target], ["ally"]))).toEqual([]);
  });

  it("offers nothing on a connected tile of a player who is not an ally", async () => {
    await unlock();
    const mine = ownTile({ x: 3, y: 3 });
    const target = ownTile({ x: 4, y: 3, ownerId: "rival" });
    expect(buildMusterActions(target, state([mine, target], []))).toEqual([]);
  });

  it("shows the player's own flag controls on allied land, and only Send Flag Home for the ally's flag on the player's land", async () => {
    await unlock();
    const flag = { ownerId: "me", amount: 10, mode: "HOLD" as const, updatedAt: 0 };
    const mine = ownTile({ x: 3, y: 3, muster: { ...flag, ownerId: "ally" } });
    const allied = ownTile({ x: 4, y: 3, ownerId: "ally", muster: flag });
    const s = state([mine, allied], ["ally"]);
    expect(buildMusterActions(allied, s).map((a) => a.id)).toContain("muster_clear");
    expect(buildMusterActions(mine, s).map((a) => [a.id, a.label])).toEqual([["muster_clear", "Send Flag Home"]]);
  });

  it("keeps the player's own flag controls after the alliance ends, so they can clear it", async () => {
    await unlock();
    const allied = ownTile({ x: 4, y: 3, ownerId: "ex-ally", muster: { ownerId: "me", amount: 10, mode: "HOLD", updatedAt: 0 } });
    expect(buildMusterActions(allied, state([ownTile({ x: 3, y: 3 }), allied], []))).toContainEqual(expect.objectContaining({ id: "muster_clear" }));
  });
});
