// Playtest Run 7: the "development slots idle" agenda row pointed at Towns with nothing to build or garrison.
import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { MAX_BUILD_CHECKS, slotTargetForTowns } from "./client-visit-agenda-slot-target.js";

const setup = (ring: Partial<Tile>) => {
  const state = createInitialState();
  state.me = "me";
  const town = { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Alder", populationTier: "TOWN" } as never } as Tile;
  state.tiles.set("5,5", town);
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (dx === 0 && dy === 0) continue;
    state.tiles.set(`${5 + dx},${5 + dy}`, { x: 5 + dx, y: 5 + dy, terrain: "LAND", ...ring } as Tile);
  }
  return { state, town };
};

describe("idle slot target", () => {
  it("is the town when it has an open build plot and a plot building it can start", () => {
    const { state, town } = setup({ ownerId: "me", ownershipState: "SETTLED" });
    expect(slotTargetForTowns(state, [town], () => true)).toEqual({ kind: "build", town: "Alder", x: 5, y: 5 });
  });

  // Review of #3357: an empty plot is no target when nothing can be built on it now (no coin, no FOOD slot).
  it("is not the town when none of its plot buildings can start, and falls back to a plot to garrison", () => {
    const { state, town } = setup({ ownerId: "me", ownershipState: "SETTLED" });
    expect(slotTargetForTowns(state, [town], () => false)).toBeUndefined();
    state.tiles.set("4,4", { ...state.tiles.get("4,4")!, ownershipState: "FRONTIER" });
    expect(slotTargetForTowns(state, [town], () => false)).toEqual({ kind: "garrison", town: "Alder", x: 4, y: 4 });
  });

  it("is nothing when every plot is built and none is left to garrison", () => {
    const { state, town } = setup({ ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } as never });
    expect(slotTargetForTowns(state, [town], () => true)).toBeUndefined();
  });

  it("is a plot to garrison when the ring is still frontier", () => {
    const { state, town } = setup({ ownerId: "me", ownershipState: "FRONTIER" });
    expect(slotTargetForTowns(state, [town], () => true)).toMatchObject({ kind: "garrison", town: "Alder" });
  });

  // Second review of #3357: each check builds a town's whole gated menu, so a rebuild asks only a few towns.
  it("asks at most a few towns whether they can build", () => {
    const { state, town } = setup({ ownerId: "me", ownershipState: "SETTLED" });
    const towns = Array.from({ length: MAX_BUILD_CHECKS + 3 }, () => town);
    let asked = 0;
    expect(slotTargetForTowns(state, towns, () => { asked += 1; return false; })).toBeUndefined();
    expect(asked).toBe(MAX_BUILD_CHECKS);
  });
});
