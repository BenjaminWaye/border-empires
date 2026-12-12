import { describe, expect, it } from "vitest";
import { InstancedMesh, Mesh, Scene, type Object3D } from "three";
import { BOMBARD_FX_DURATION_MS, createBombardFxLayer, type BombardTileOutcome } from "./client-map-3d-bombard-fx.js";

const grid3x3: BombardTileOutcome[] = [];
for (let dy = -1; dy <= 1; dy += 1) {
  for (let dx = -1; dx <= 1; dx += 1) {
    grid3x3.push({ dx, dy, outcome: (dx + dy) % 2 === 0 ? "hit" : "miss" });
  }
}

const options = { random: () => 0.5, reducedMotion: () => false };

const instanced = (root: Object3D): InstancedMesh[] => {
  const found: InstancedMesh[] = [];
  root.traverse((child) => {
    if (child instanceof InstancedMesh) found.push(child);
  });
  return found;
};

const liveInstances = (root: Object3D): number => instanced(root).reduce((sum, mesh) => sum + mesh.count, 0);

describe("bombard FX layer", () => {
  it("spawns one tile group per reported outcome under a single anchored instance", () => {
    const fx = createBombardFxLayer(new Scene(), undefined, options);
    fx.spawn(10, 20, 0.5, grid3x3);

    expect(fx.group.children.length).toBe(1);
    const entry = fx.group.children[0]!;
    expect(entry.position.x).toBe(10);
    expect(entry.position.z).toBe(20);
    const tileGroups = entry.children.filter((c) => c.type === "Group" && !c.children.some((g) => g instanceof InstancedMesh));
    expect(tileGroups.length).toBe(9);

    fx.dispose();
    expect(fx.group.children.length).toBe(0);
  });

  it("gives hit tiles a flash, shockwave ring and scorch mark; miss tiles none", () => {
    const fx = createBombardFxLayer(new Scene(), undefined, options);
    fx.spawn(0, 0, 0, [{ dx: 0, dy: 0, outcome: "hit" }, { dx: 1, dy: 0, outcome: "miss" }]);

    const entry = fx.group.children[0]!;
    const [hitTile, missTile] = entry.children;
    expect(hitTile!.children.filter((c) => c instanceof Mesh && !(c instanceof InstancedMesh)).length).toBe(3);
    expect(missTile!.children.length).toBe(0);

    fx.dispose();
  });

  it("throws physical debris, fire and smoke as instanced particles once the shell lands", () => {
    const fx = createBombardFxLayer(new Scene(), undefined, options);
    const start = performance.now();
    fx.spawn(0, 0, 0, [{ dx: 0, dy: 0, outcome: "hit" }]);
    const entry = fx.group.children[0]!;

    for (let t = 0; t <= 900; t += 16) fx.update(start + t);

    const meshes = instanced(entry);
    expect(meshes.length).toBe(3);
    expect(meshes.every((mesh) => mesh.count > 0)).toBe(true);

    fx.dispose();
  });

  it("thins the burst for players who prefer reduced motion", () => {
    const measure = (reducedMotion: boolean): number => {
      const fx = createBombardFxLayer(new Scene(), undefined, { random: () => 0.5, reducedMotion: () => reducedMotion });
      const start = performance.now();
      fx.spawn(0, 0, 0, grid3x3);
      for (let t = 0; t <= 700; t += 16) fx.update(start + t);
      const count = liveInstances(fx.group);
      fx.dispose();
      return count;
    };
    expect(measure(true)).toBeLessThan(measure(false) / 2);
  });

  it("removes expired entries on update", () => {
    const fx = createBombardFxLayer(new Scene(), undefined, options);
    fx.spawn(0, 0, 0, grid3x3);
    expect(fx.group.children.length).toBe(1);

    fx.update(performance.now() + BOMBARD_FX_DURATION_MS + 10);

    expect(fx.group.children.length).toBe(0);
    fx.dispose();
  });

  it("caps simultaneous strikes so a flood of siege battles stays bounded", () => {
    const fx = createBombardFxLayer(new Scene(), undefined, options);
    for (let i = 0; i < 30; i += 1) fx.spawn(i, 0, 0, [{ dx: 0, dy: 0, outcome: "hit" }]);
    expect(fx.group.children.length).toBeLessThanOrEqual(12);
    fx.dispose();
  });
});

describe("bombard FX clock", () => {
  it("does not replay simulation time when update is called with an older timestamp", () => {
    const run = (interleaveStaleClock: boolean): number => {
      const fx = createBombardFxLayer(new Scene(), undefined, options);
      const start = performance.now();
      fx.spawn(0, 0, 0, [{ dx: 0, dy: 0, outcome: "hit" }]);
      for (let t = 0; t <= 2000; t += 16) fx.update(start + t);
      // A second caller replaying an older clock must be a no-op, not rewind the sim.
      if (interleaveStaleClock) for (let t = 0; t <= 2000; t += 16) fx.update(start + t);
      for (let t = 2016; t <= 2400; t += 16) fx.update(start + t);
      const count = liveInstances(fx.group);
      fx.dispose();
      return count;
    };
    const control = run(false);
    expect(control).toBeGreaterThan(0);
    expect(run(true)).toBe(control);
  });
});
