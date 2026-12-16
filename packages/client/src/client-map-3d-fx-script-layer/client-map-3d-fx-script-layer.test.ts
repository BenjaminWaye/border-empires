import { describe, expect, it } from "vitest";
import { InstancedMesh, Mesh, Scene, type Object3D } from "three";
import { fxArcaneBurst } from "../client-fx-physics/ability-recipes/fx-arcane-burst.js";
import { createFxScriptLayer } from "./client-map-3d-fx-script-layer.js";

const script = fxArcaneBurst([0.5, 0.8, 1]);
const liveInstances = (root: Object3D): number => {
  let sum = 0;
  root.traverse((child) => {
    if (child instanceof InstancedMesh) sum += child.count;
  });
  return sum;
};

describe("fx script layer (3D)", () => {
  it("plays a script as one anchored instance with particles and ground marks, then removes it", () => {
    let clock = 1000;
    const fx = createFxScriptLayer(new Scene(), "test-fx", { random: () => 0.5, reducedMotion: () => false, now: () => clock });
    fx.spawn(3, 4, 0.2, script);
    expect(fx.group.children.length).toBe(1);
    const entry = fx.group.children[0]!;
    expect(entry.position.x).toBe(3);
    expect(entry.position.z).toBe(4);
    const marks = entry.children.filter((c) => c instanceof Mesh && !(c instanceof InstancedMesh));
    expect(marks.length).toBe(2);

    for (; clock <= 1300; clock += 16) fx.update(clock);
    expect(liveInstances(fx.group)).toBeGreaterThan(5);
    expect(marks.some((m) => m.visible)).toBe(true);

    fx.update(clock + 20_000);
    expect(fx.group.children.length).toBe(0);
    fx.dispose();
  });

  it("thins effects for reduced motion", () => {
    const measure = (reduced: boolean): number => {
      let clock = 0;
      const fx = createFxScriptLayer(new Scene(), "t", { random: () => 0.5, reducedMotion: () => reduced, now: () => clock });
      fx.spawn(0, 0, 0, script);
      for (; clock <= 200; clock += 16) fx.update(clock);
      const n = liveInstances(fx.group);
      fx.dispose();
      return n;
    };
    expect(measure(true)).toBeLessThan(measure(false));
  });

  it("caps simultaneous effects", () => {
    const fx = createFxScriptLayer(new Scene(), "t", { random: () => 0.5, reducedMotion: () => false });
    for (let i = 0; i < 40; i += 1) fx.spawn(i, 0, 0, script);
    expect(fx.liveCount()).toBeLessThanOrEqual(16);
    fx.dispose();
  });
});
