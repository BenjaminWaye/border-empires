import { REGIMENTS_MESSAGE_TYPE, WORLD_WIDTH, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { dispatchRegimentFlagAction, openTrainHomes, regimentFlagActions, regimentsOnTheWayNote } from "./client-regiments-flag-actions.js";
import { keepsFlagMenuOpen, buildMusterActions } from "../client-muster-tile-actions.js";
import { flagHasNoRegiments } from "./client-regiments-empty-flag.js";

// Owner 2026-12-23: with flags filling only from regiments, the flag had no way to get them.
const regiment = (id: string, homeX: number, status: RegimentState["status"] = "STATIONED"): RegimentState => ({ id, homeX, homeY: 0, size: 100, status });
const push = (regiments: RegimentState[]): void => {
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 1_000, regiments }, 1_000);
};

const setup = () => {
  const state = createInitialState();
  state.me = "me";
  state.manpower = 1_000;
  const flag: Tile = { x: 10, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 0, mode: "HOLD", updatedAt: 0 } };
  state.tiles.set("10,0", flag);
  state.tiles.set("2,0", { x: 2, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } } as Tile);
  state.tiles.set("8,0", { x: 8, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me", status: "active" } } as Tile);
  return { state, flag };
};

describe("a flag's regiment actions", () => {
  afterEach(() => resetClientRegiments());

  it("shows nothing while regiments are off", () => {
    const { state, flag } = setup();
    expect(regimentFlagActions(flag, state)).toEqual([]);
  });

  // Round 19 (pt-predator): an empty flag led with Train, so a regiment arriving swapped Attack for it under the thumb.
  it("keeps the rows that are always there in one order, whatever its regiments do", () => {
    const { state, flag } = setup();
    const ids = (tile: Tile): string[] => buildMusterActions(tile, state).map((action) => action.id);
    const steady = ["muster_march", "muster_orders", "muster_train_regiment", "muster_call_regiment", "muster_clear"];
    const on = (...sizes: number[]): Tile => ({ ...flag, muster: { ...flag.muster!, amount: 100, regiments: sizes.map((size, i) => ({ id: `r${i}`, homeX: 8, homeY: 0, size })) } });
    for (const waiting of [[], [regiment("a", 8)], [regiment("a", 8), regiment("b", 2)], [regiment("a", 8, "TRAINING")]]) {
      push(waiting);
      for (const tile of [flag, on(100), on(100, 40)]) expect(ids(tile).slice(0, steady.length)).toEqual(steady);
    }
    push([regiment("a", 8), regiment("b", 2)]);
    expect(ids(on(100)).slice(steady.length)).toEqual(["muster_call_all_regiments", "muster_send_regiment_home"]);
  });

  it("calls the nearest waiting regiment, or all of them", () => {
    const { state, flag } = setup();
    push([regiment("far", 2), regiment("near", 8), regiment("busy", 8, "MARCHING")]);
    const ids = regimentFlagActions(flag, state).map((action) => action.id);
    expect(ids).toEqual(["muster_train_regiment", "muster_call_regiment", "muster_call_all_regiments"]);
    const send = vi.fn(() => true);
    dispatchRegimentFlagAction("muster_call_regiment", flag, { state, sendGameMessage: send });
    expect(send).toHaveBeenCalledWith({ type: "SEND_REGIMENT", regimentId: "near", x: 10, y: 0 });
    send.mockClear();
    dispatchRegimentFlagAction("muster_call_all_regiments", flag, { state, sendGameMessage: send });
    expect(send.mock.calls.map((call) => (call as unknown as [{ regimentId: string }])[0].regimentId)).toEqual(["near", "far"]);
  });

  // Six-player playtest 2027-01-05 (pt-oldphone): Train and Call swapped places after each order.
  it("keeps Train and Call where they are when the last waiting regiment sets off", () => {
    const { state, flag } = setup();
    const rows = (status: RegimentState["status"]): string[] => {
      push([regiment("a", 8, status)]);
      return regimentFlagActions(flag, state).map((action) => action.id);
    };
    expect(rows("STATIONED")).toEqual(rows("MARCHING"));
  });

  // Playtest 2026-12-27: a regiment whose fort fell was offered a walk to the fallen fort.
  it("sends a regiment whose home fell to a town with room", () => {
    const { state, flag } = setup();
    push([]);
    flag.muster = { ...flag.muster!, amount: 100, regiments: [{ id: "a", homeX: 2, homeY: 0, size: 100 }] };
    const cost = (): string | undefined => regimentFlagActions(flag, state).find((action) => action.id === "muster_send_regiment_home")?.cost;
    expect(cost()).toBe("to (2, 0)");
    state.tiles.set("2,0", { ...state.tiles.get("2,0")!, ownerId: "rival" });
    expect(cost()).toBe("to a town with room");
  });

  it("trains at the nearest town or AFC with room", () => {
    const { state, flag } = setup();
    push([]);
    const send = vi.fn(() => true);
    dispatchRegimentFlagAction("muster_train_regiment", flag, { state, sendGameMessage: send });
    // Owner 2026-12-26: it marches to this flag by itself once trained.
    expect(send).toHaveBeenCalledWith({ type: "TRAIN_REGIMENT", x: 8, y: 0, flagX: flag.x, flagY: flag.y });
    push(Array.from({ length: 6 }, (_, i) => regiment(`a${i}`, 8, "TRAINING")));
    send.mockClear();
    dispatchRegimentFlagAction("muster_train_regiment", flag, { state, sendGameMessage: send });
    expect(send).toHaveBeenCalledWith({ type: "TRAIN_REGIMENT", x: 2, y: 0, flagX: flag.x, flagY: flag.y });
  });

  // Playtest 2026-12-29: "Trains 2 · here in 22m" for a home a few tiles away, over the map's seam.
  it("measures over the map's seam", () => {
    const { state, flag } = setup();
    push([]);
    state.tiles.set(`${WORLD_WIDTH - 3},0`, { x: WORLD_WIDTH - 3, y: 0, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } } as Tile);
    expect(openTrainHomes(state, { ...flag, x: 1 }).map((home) => home.x)).toEqual([2, WORLD_WIDTH - 3, 8]);
  });

  it("says why Call and Train are unavailable", () => {
    const { state, flag } = setup();
    state.manpower = 50;
    push([]);
    const [train, call] = regimentFlagActions(flag, state);
    expect(call?.disabledReason).toBe("No regiment is waiting");
    expect(train?.disabledReason).toBe("Needs 100 manpower");
  });

  // Owner 2026-12-23: "I need to see how long time is remaining for training of regiment and be able to press it
  // multiple times" -- "It could say on the call regiment button".
  it("shows on Call Regiment how long until the next regiment finishes training", () => {
    const { state, flag } = setup();
    const training = (id: string, readyAt: number): RegimentState => ({ ...regiment(id, 8, "TRAINING"), readyAt });
    push([training("a", 46_000), training("b", 106_000)]);
    const [train, call] = regimentFlagActions(flag, state, 1_000);
    expect(call).toMatchObject({ id: "muster_call_regiment", cost: "Ready in 45s", disabled: true, disabledReason: "Still training" });
    expect(train?.detail).toContain("Next ready in 45s · 2 training, all in 1m 45s");

    push([regiment("w", 8), training("a", 46_000)]);
    expect(regimentFlagActions(flag, state, 1_000)[1]?.cost).toBe("1 waiting · 4s · next in 45s");
  });

  it("keeps the flag menu open after Train and Call, so they can be pressed again", () => {
    expect(keepsFlagMenuOpen("muster_train_regiment")).toBe(true);
    expect(keepsFlagMenuOpen("muster_call_regiment")).toBe(true);
    expect(keepsFlagMenuOpen("muster_call_all_regiments")).toBe(true);
    expect(keepsFlagMenuOpen("muster_expand_cap")).toBe(true);
    expect(keepsFlagMenuOpen("muster_remove")).toBe(false);
  });

  // Owner 2026-12-23: "I pressed call all regiments but nothing happened I see no regiemnts on the way".
  it("shows on Call Regiment the regiments marching to this flag", () => {
    const { state, flag } = setup();
    const marching = (id: string, arrivesAt: number, targetX = 10): RegimentState => ({ ...regiment(id, 8, "MARCHING"), targetX, targetY: 0, arrivesAt });
    push([marching("a", 166_000), marching("b", 226_000), marching("elsewhere", 50_000, 99)]);
    const [, call] = regimentFlagActions(flag, state, 1_000);
    expect(call).toMatchObject({ cost: "2 on the way · first in 2m 45s", disabled: true, disabledReason: "None left to call" });
    expect(call?.detail).toBe("2 regiments are marching here: the first arrives in 2m 45s, the last in 3m 45s.");
  });

  // Owner 2026-12-23: "Still nothing that says that regiments are marching towards the flag after pressing call
  // regiments" -- with some still waiting, and on the flag's status lines.
  it("says regiments are on the way even while others still wait", () => {
    const { state, flag } = setup();
    push([regiment("w", 8), { ...regiment("m", 8, "MARCHING"), targetX: 10, targetY: 0, arrivesAt: 7_000 }]);
    expect(regimentFlagActions(flag, state, 1_000)[1]?.cost).toBe("1 waiting · 4s · 1 on the way");
    expect(regimentsOnTheWayNote(flag, 1_000)).toBe("1 regiment on the way, arrives in 6s.");
    expect(regimentsOnTheWayNote({ x: 99, y: 0 }, 1_000)).toBe("");
  });

  it("says when a regiment is training for this flag, so the flag isn't warned empty", () => {
    const { flag } = setup();
    push([{ ...regiment("t1", 8, "TRAINING"), readyAt: 1_000 + 45_000, forFlagX: flag.x, forFlagY: flag.y }]);
    expect(regimentsOnTheWayNote(flag, 1_000)).toBe("1 regiment training for this flag, first ready in 45s.");
    expect(flagHasNoRegiments({ x: flag.x, y: flag.y, amount: 0 })).toBe(false);
  });
});
