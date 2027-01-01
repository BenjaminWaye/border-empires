import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { estimateTileWinChance } from "../client-win-chance-paint-trigger.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

const camp: Tile = { x: 1, y: 0, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" };
const state = { me: "me", tiles: new Map([["1,0", camp]]) };
const at = (committedManpower: number, strength?: number): number => estimateTileWinChance(state, camp, { committedManpower, baseMusterCost: 60, strength }, 0.3);

beforeEach(() => applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: 0, regiments: [] }));
afterEach(() => resetClientRegiments());

// Six-player playtest 2027-01-07 (pt-grandparent): Normal with two regiments and Extra with three both read 58%.
it("lets a third worn regiment lift a camp's odds by the men it brings", () => {
  expect(at(90, 240)).toBeGreaterThan(at(60, 170));
  expect(at(90, 240)).toBeLessThan(at(90));
  expect(at(90, 200)).toBeCloseTo(at(60));
});
