import { afterEach, describe, expect, it, vi } from "vitest";
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { wornLine, wornStrength } from "../client-regiments/client-regiments-march-strength.js";
import type { Tile } from "../client-types.js";
import { canMoveArmy, moveArmyTo } from "./client-army-move.js";

const regiment = (id: string, size = 100) => ({ id, homeX: 1, homeY: 1, size });
const flag = { x: 5, y: 5, terrain: "LAND", ownerId: "me", muster: { ownerId: "me", amount: 200, mode: "HOLD", updatedAt: 0, regiments: [regiment("a"), regiment("b")] } } as unknown as Tile;
const world = { me: "me", tiles: new Map<string, Tile>([["5,5", flag], ["9,5", { x: 9, y: 5, terrain: "LAND", ownerId: "me" } as Tile], ["12,5", { x: 12, y: 5, terrain: "LAND", ownerId: "foe" } as Tile]]) };
const regimentsOn = (): boolean => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }, 0);
afterEach(() => resetClientRegiments());

describe("moving an army across your own land", () => {
  it("sends it at once and says when it is there; enemy land is left to the march sheet", () => {
    regimentsOn();
    const deps = { sendGameMessage: vi.fn(() => true), pushFeed: vi.fn() };
    expect(moveArmyTo(world, flag, { x: 9, y: 5 }, deps)).toBe(true);
    expect(deps.sendGameMessage).toHaveBeenCalledWith({ type: "SET_MUSTER", x: 5, y: 5, mode: "MARCH", targetX: 9, targetY: 5 });
    expect(deps.pushFeed.mock.calls[0]![0]).toMatch(/^Army moving to \(9, 5\) · ~/);
    expect(moveArmyTo(world, flag, { x: 12, y: 5 }, deps)).toBe(false);
    expect(deps.sendGameMessage).toHaveBeenCalledTimes(1);
  });

  it("is not offered with regiments off", () => {
    expect(canMoveArmy(world, flag)).toBe(false);
  });
});

describe("what worn regiments are worth on a march", () => {
  it("is the strength of the ones it sends", () => {
    const worn = { muster: { ownerId: "me", regiments: [regiment("a", 40), regiment("b", 40)] } };
    expect(wornStrength(worn, "me", 2)).toBe(80);
    expect(wornLine(80, 2)).toBe("Worn: 80 of 200 strong");
    expect(wornStrength(flag, "me", 2)).toBeUndefined();
    expect(wornStrength(worn, "me", 3)).toBeUndefined();
    expect(wornLine(195, 2)).toBe("");
  });
});
