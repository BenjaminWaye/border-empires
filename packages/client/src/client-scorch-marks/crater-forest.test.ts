import { describe, expect, it } from "vitest";
import { WORLD_WIDTH } from "@border-empires/shared";
import { applyScorchMarks, createInitialScorchMarkState } from "./client-scorch-marks.js";
import { craterClearsForestAt, craterForestKey } from "./crater-forest.js";

const NOW = 1_000_000;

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

  it("asks for one 3D rebuild per crater, none for ordinary burns", () => {
    const state = createInitialScorchMarkState();
    applyScorchMarks(state, [{ x: 40, y: 40, occurredAt: NOW, source: "bombard" }], NOW);
    expect(craterForestKey(state)).toBe("");
    applyScorchMarks(state, [{ x: 5, y: 6, occurredAt: NOW, source: "crater" }], NOW);
    expect(craterForestKey(state)).toBe("5,6");
  });
});
