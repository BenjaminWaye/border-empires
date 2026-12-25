import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";
import { applyScorchMarks, createInitialScorchMarkState as createMarks } from "./client-scorch-marks.js";
import { craterClearsForestAt, craterForestKey, treesOutsideCrater } from "./crater-forest.js";

const NOW = 1_000_000;
const createInitialScorchMarkState = (known = true) => ({ ...createMarks(), tiles: { has: () => known } });

describe("forest in a Worldbreaker crater", () => {
  it("is cleared over the 3x3, across the world's edge, and nowhere else", () => {
    const state = createInitialScorchMarkState();
    expect(craterClearsForestAt(state, 0, 10)).toBe(false);
    applyScorchMarks(state, [{ x: 0, y: 10, occurredAt: NOW, source: "crater" }, { x: 40, y: 40, occurredAt: NOW, source: "bombard" }], NOW);
    expect(craterClearsForestAt(state, 0, 10)).toBe(true);
    expect(craterClearsForestAt(state, 1, 11)).toBe(true);
    expect(craterClearsForestAt(state, WORLD_WIDTH - 1, 9)).toBe(true);
    expect(craterClearsForestAt(state, 2, 10)).toBe(false);
    expect(craterClearsForestAt(state, 40, 40)).toBe(false);
  });

  it("stays standing while the crater's own tile is unknown, since no crater is drawn then", () => {
    const state = createInitialScorchMarkState(false);
    applyScorchMarks(state, [{ x: 5, y: 6, occurredAt: NOW, source: "crater" }], NOW);
    expect(craterClearsForestAt(state, 5, 6)).toBe(false);
    expect(craterForestKey(state)).toBe("");
  });

  it("filters 2D trees: none in a crater, the war's own filter elsewhere", () => {
    const state = createInitialScorchMarkState();
    const onlyFirst = (slot: number): boolean => slot === 0;
    expect(treesOutsideCrater(state, 5, 6, undefined)).toBeUndefined();
    applyScorchMarks(state, [{ x: 5, y: 6, occurredAt: NOW, source: "crater" }], NOW);
    expect(treesOutsideCrater(state, 6, 7, undefined)!(0)).toBe(false);
    expect(treesOutsideCrater(state, 20, 20, undefined)!(1)).toBe(true);
    expect([0, 1].map(treesOutsideCrater(state, 20, 20, onlyFirst)!)).toEqual([true, false]);
  });

  it("asks for one 3D rebuild per crater, none for ordinary burns", () => {
    const state = createInitialScorchMarkState();
    applyScorchMarks(state, [{ x: 40, y: 40, occurredAt: NOW, source: "bombard" }], NOW);
    expect(craterForestKey(state)).toBe("");
    applyScorchMarks(state, [{ x: 5, y: 6, occurredAt: NOW, source: "crater" }], NOW);
    expect(craterForestKey(state)).toBe("5,6");
  });
});
