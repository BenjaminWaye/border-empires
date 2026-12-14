import { describe, expect, it } from "vitest";
import { Group } from "three";
import { createSiphonDrainOverlay } from "./client-map-3d-siphon-drain.js";

const flat = { cornerYAt: () => 0.1 };

describe("3D Siphon drain overlay", () => {
  it("runs a ground current from every drained tile to its tower and sparks on each tile", () => {
    const parent = new Group();
    const overlay = createSiphonDrainOverlay(parent, flat);
    overlay.clear();
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) overlay.addDrainedTile(dx, dy, 10 + dx, 10 + dy, "16,9");
    overlay.commit();
    overlay.tick(1_000);
    expect(overlay.debugState()).toMatchObject({ tiles: 9, currents: 9 });
    expect(overlay.debugState().indices).toBeGreaterThan(0);
  });

  it("follows the terrain and never dips under the sea", () => {
    const parent = new Group();
    const overlay = createSiphonDrainOverlay(parent, { cornerYAt: () => -5 });
    overlay.addDrainedTile(0, 0, 10, 10, "14,10");
    overlay.tick(0);
    const core = (parent.children[0] as Group).children.find((child) => child.name === "siphon-drain-core") as unknown as { geometry: { getAttribute: (n: string) => { array: Float32Array } } };
    expect(core.geometry.getAttribute("position").array[1]).toBeGreaterThan(-0.06);
  });

  it("gives a legacy timed drain (no tower) sparks but no current, and clears on rebuild", () => {
    const parent = new Group();
    const overlay = createSiphonDrainOverlay(parent, flat);
    overlay.addDrainedTile(0, 0, 3, 3, undefined);
    expect(overlay.debugState()).toMatchObject({ tiles: 1, currents: 0 });
    overlay.clear();
    overlay.tick(0);
    expect(overlay.debugState()).toEqual({ tiles: 0, currents: 0, indices: 0 });
    overlay.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
