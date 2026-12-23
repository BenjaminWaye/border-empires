import { REGIMENTS_MESSAGE_TYPE, type RegimentState } from "@border-empires/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";
import { dispatchRegimentFlagAction, regimentFlagActions } from "./client-regiments-flag-actions.js";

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

  it("calls the nearest waiting regiment, or all of them", () => {
    const { state, flag } = setup();
    push([regiment("far", 2), regiment("near", 8), regiment("busy", 8, "MARCHING")]);
    const ids = regimentFlagActions(flag, state).map((action) => action.id);
    expect(ids).toEqual(["muster_call_regiment", "muster_call_all_regiments", "muster_train_regiment"]);
    const send = vi.fn(() => true);
    dispatchRegimentFlagAction("muster_call_regiment", flag, { state, sendGameMessage: send });
    expect(send).toHaveBeenCalledWith({ type: "SEND_REGIMENT", regimentId: "near", x: 10, y: 0 });
    send.mockClear();
    dispatchRegimentFlagAction("muster_call_all_regiments", flag, { state, sendGameMessage: send });
    expect(send.mock.calls.map((call) => (call as unknown as [{ regimentId: string }])[0].regimentId)).toEqual(["near", "far"]);
  });

  it("trains at the nearest town or AFC with room", () => {
    const { state, flag } = setup();
    push([]);
    const send = vi.fn(() => true);
    dispatchRegimentFlagAction("muster_train_regiment", flag, { state, sendGameMessage: send });
    expect(send).toHaveBeenCalledWith({ type: "TRAIN_REGIMENT", x: 8, y: 0 });
    push(Array.from({ length: 6 }, (_, i) => regiment(`a${i}`, 8, "TRAINING")));
    send.mockClear();
    dispatchRegimentFlagAction("muster_train_regiment", flag, { state, sendGameMessage: send });
    expect(send).toHaveBeenCalledWith({ type: "TRAIN_REGIMENT", x: 2, y: 0 });
  });

  it("says why Call and Train are unavailable", () => {
    const { state, flag } = setup();
    state.manpower = 50;
    push([]);
    const [call, train] = regimentFlagActions(flag, state);
    expect(call?.disabledReason).toBe("No regiment is waiting");
    expect(train?.disabledReason).toBe("Needs 100 manpower");
  });
});
