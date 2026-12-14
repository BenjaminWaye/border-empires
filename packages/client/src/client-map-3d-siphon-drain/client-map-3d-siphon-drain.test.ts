import { describe, expect, it } from "vitest";
import { Group, InstancedMesh, LineSegments } from "three";
import { createSiphonDrainOverlay } from "./client-map-3d-siphon-drain.js";

const meshes = (group: Group) => {
  const inner = group.children[0] as Group;
  const byName = (name: string) => inner.children.find((child) => child.name === name)!;
  return { whirl: byName("siphon-drain-whirl") as InstancedMesh, motes: byName("siphon-drain-motes") as InstancedMesh, line: byName("siphon-drain-tether") as LineSegments };
};

describe("3D Siphon drain overlay", () => {
  it("puts a whirl on every drained tile and one tether + motes per siphon", () => {
    const parent = new Group();
    const overlay = createSiphonDrainOverlay(parent, 32);
    overlay.clear();
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) overlay.addDrainedTile(dx, dy, 0, 10 + dx, 10 + dy, "14,10");
    overlay.addSiphonTower("14,10", 4, 0, 0.2);
    overlay.commit();
    overlay.tick(1_000);
    const { whirl, motes, line } = meshes(parent);
    expect(overlay.debugState()).toEqual({ whirls: 9, tethers: 1 });
    expect(whirl.count).toBe(9);
    expect(motes.count).toBeGreaterThan(0);
    expect(line.geometry.drawRange.count).toBeGreaterThan(0);
  });

  it("draws a legacy timed drain (no tower) as a whirl with no tether, and clears on rebuild", () => {
    const parent = new Group();
    const overlay = createSiphonDrainOverlay(parent, 8);
    overlay.addDrainedTile(0, 0, 0, 3, 3, undefined);
    overlay.commit();
    expect(overlay.debugState()).toEqual({ whirls: 1, tethers: 0 });
    overlay.clear();
    overlay.commit();
    expect(meshes(parent).whirl.count).toBe(0);
    overlay.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
