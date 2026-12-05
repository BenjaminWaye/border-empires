import { describe, expect, it } from "vitest";
import { createCameraInputsChangeCheck } from "./client-map-3d-camera-inputs.js";

describe("camera inputs change check (3D)", () => {
  it("reports the first call and every change, and nothing while still", () => {
    const changed = createCameraInputsChangeCheck();
    const state = { zoom: 30, camX: 10, camY: 20, camSubX: 0, camSubY: 0 };
    const origin = { camX: 10, camY: 20 };
    expect(changed(state, 800, 600, origin)).toBe(true);
    expect(changed(state, 800, 600, origin)).toBe(false);
    state.camSubX = 0.25;
    expect(changed(state, 800, 600, origin)).toBe(true);
    expect(changed(state, 800, 601, origin)).toBe(true);
    origin.camX = 11;
    expect(changed(state, 800, 601, origin)).toBe(true);
    state.zoom = 31;
    expect(changed(state, 800, 601, origin)).toBe(true);
    expect(changed(state, 800, 601, origin)).toBe(false);
  });
});
