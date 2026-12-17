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
    expect(overlay.debugState()).toMatchObject({ tiles: 0, currents: 0, indices: 0 });
    overlay.dispose();
    expect(parent.children).toHaveLength(0);
  });

  // PR #3335 review: tick() re-uploaded ~1.4 MB of buffers every frame even with
  // no Siphon anywhere. An idle overlay must cost no uploads; a live one uploads
  // once per frame and stops after it empties.
  it("uploads nothing while no tile is drained", () => {
    const overlay = createSiphonDrainOverlay(new Group(), flat);
    for (let frame = 0; frame < 5; frame += 1) overlay.tick(frame * 16);
    expect(overlay.debugState().uploads).toBe(0);
    overlay.addDrainedTile(0, 0, 10, 10, "14,10");
    overlay.tick(100);
    overlay.tick(116);
    expect(overlay.debugState().uploads).toBe(2);
    overlay.clear();
    overlay.tick(132);
    overlay.tick(148);
    expect(overlay.debugState()).toMatchObject({ uploads: 2, indices: 0 });
  });

  it("counts currents dropped when the point budget is full", () => {
    const overlay = createSiphonDrainOverlay(new Group(), flat);
    for (let i = 0; i < 400; i += 1) overlay.addDrainedTile(0, 0, i, 0, `${i},30`);
    expect(overlay.debugState().droppedCurrents).toBeGreaterThan(0);
    expect(overlay.debugState().currents + overlay.debugState().droppedCurrents).toBe(400);
  });
});
