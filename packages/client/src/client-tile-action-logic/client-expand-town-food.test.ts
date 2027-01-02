// Regression (six-player playtest 2027-01-02, pt-grandparent): Expand To an unclaimed town said "80 manpower"; a minute later
// it was garrisoned automatically and went hungry, with no manpower left to feed it.
import { expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { expandToAction } from "./client-tile-action-neutral.js";

const row = (supply: number, town: boolean) => {
  const state = createInitialState();
  Object.assign(state, { me: "me", manpower: 500, manpowerCap: 1_000, serverReach: new Set(["9,9"]) });
  state.resourceSlots = { supply: { ...state.resourceSlots.supply, FOOD: supply }, demand: { ...state.resourceSlots.demand, FOOD: 4 } };
  const tile = { x: 9, y: 9, terrain: "LAND", ...(town ? { town: { name: "Brassenwick", type: "FARMING", populationTier: "TOWN" } } : {}) } as Tile;
  return expandToAction(state, tile, { pickOriginForTarget: () => ({ x: 8, y: 9 }) as Tile, keyFor: (x, y) => `${x},${y}` });
};

it("says what food an unclaimed town lacks, before its price", () => {
  expect(row(4, true)?.cost).toMatch(/^\d+ food short · /);
  expect(row(40, true)?.cost).not.toContain("food");
  expect(row(4, false)?.cost).not.toContain("food");
});
