import { describe, expect, it } from "vitest";
import { arrowGestureConfirmInvalidatedByTileDeltaBatch } from "../client-arrow-gesture-confirm-invalidate.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { armyAt, armyStandsAt, marchCardFollowsArmy } from "./client-march-card-army.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;
const flag = (ids: string[]) => ({ ownerId: "me", amount: 100 * ids.length, mode: "MARCH", updatedAt: 0, regiments: ids.map((id) => ({ id, homeX: 1, homeY: 1, size: 100 })) });
const own = (x: number, muster?: unknown): Tile => ({ x, y: 1, terrain: "LAND", ownerId: "me", ...(muster ? { muster } : {}) }) as Tile;

// Six-player playtest 2027-01-07 (pt-predator): the card closed as the army stepped on, and a march confirmed then
// raised an empty flag on the tile it had left.
describe("the march card of an army that steps on", () => {
  const steppedOn = () => {
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("1,1", own(1, flag(["a", "b"])));
    state.tiles.set("9,1", own(9, flag(["z"])));
    const origin = { x: 1, y: 1 };
    const army = armyAt(state, origin)!;
    state.pendingArrowGestureConfirm = { origin, target: { x: 20, y: 1 }, army };
    state.tiles.set("2,1", own(2, flag(["a", "b"])));
    state.tiles.set("1,1", own(1));
    return { state, origin, army };
  };

  it("goes along with it and stays open", () => {
    const { state, origin } = steppedOn();
    marchCardFollowsArmy(state);
    expect(origin).toEqual({ x: 2, y: 1 });
    expect(arrowGestureConfirmInvalidatedByTileDeltaBatch(state, [{ x: 2, y: 1 }, { x: 1, y: 1 }], keyFor)).toBe(false);
  });

  it("finds it once the card has closed, and nothing once it is gone", () => {
    const { state, origin, army } = steppedOn();
    expect(armyStandsAt(state, army, origin)).toEqual({ x: 2, y: 1 });
    state.tiles.set("2,1", own(2));
    expect(armyStandsAt(state, army, origin)).toBeUndefined();
    marchCardFollowsArmy(state);
    expect(arrowGestureConfirmInvalidatedByTileDeltaBatch(state, [{ x: 1, y: 1 }], keyFor)).toBe(true);
  });
});
