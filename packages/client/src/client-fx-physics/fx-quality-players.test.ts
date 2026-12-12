import { describe, expect, it } from "vitest";
import { InstancedMesh, Mesh, Scene, type Object3D } from "three";
import { fxArcaneBurst } from "./ability-recipes/fx-arcane-burst.js";
import { createFxQualityGovernor, type FxQualityGovernor } from "./fx-quality.js";
import { createFxScriptLayer } from "../client-map-3d-fx-script-layer/client-map-3d-fx-script-layer.js";
import { createBombardFxLayer } from "../client-map-3d-bombard-fx/client-map-3d-bombard-fx.js";
import { createFxScripts2D } from "../client-map-render-2d-fx-scripts/client-map-render-2d-fx-scripts.js";
import { createBombardFx2D } from "../client-map-render-2d-bombard-fx/client-map-render-2d-bombard-fx.js";

// Every fx player on both renderers follows the shared quality governor: new
// effects thin with quality and the global particle budget, ground marks
// always play, and players report their live particles.

const struggling = (): FxQualityGovernor => {
  const governor = createFxQualityGovernor({ lowEndDevice: true });
  for (let t = 0; t < 6000; t += 60) governor.recordFrame(t);
  return governor;
};
/** A governor whose particle budget is already spent by some other player. */
const exhausted = (): FxQualityGovernor => {
  const governor = createFxQualityGovernor({ lowEndDevice: false });
  governor.trackParticles(() => governor.particleCap());
  return governor;
};
const countingCtx = (): { ctx: CanvasRenderingContext2D; arcs: () => number } => {
  let arcs = 0;
  const noop = (): void => undefined;
  const ctx = {
    save: noop, restore: noop, translate: noop, rotate: noop, beginPath: noop, fill: noop, stroke: noop, fillRect: noop,
    arc: () => void (arcs += 1), globalCompositeOperation: "source-over", fillStyle: "", strokeStyle: "", lineWidth: 1
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, arcs: () => arcs };
};
const instances = (root: Object3D): number => {
  let sum = 0;
  root.traverse((child) => {
    if (child instanceof InstancedMesh) sum += child.count;
  });
  return sum;
};
const BOMBARD_TILES = [{ dx: 0, dy: 0, outcome: "hit" as const }, { dx: 1, dy: 0, outcome: "miss" as const }];

describe("fx players follow the quality governor", () => {
  it("2D scripts: a struggling device draws far fewer particles, and the player reports them", () => {
    const arcsAt = (governor: FxQualityGovernor): number => {
      const fx = createFxScripts2D({ random: () => 0.5, reducedMotion: () => false, governor });
      fx.play(0, 0, fxArcaneBurst([1, 0.8, 0.3]), 0);
      expect(governor.liveParticles(0)).toBeGreaterThan(0);
      const { ctx, arcs } = countingCtx();
      for (let t = 0; t <= 600; t += 16) fx.draw({ ctx, tileCenter: () => ({ sx: 0, sy: 0 }), size: 32, nowMs: t });
      return arcs();
    };
    const full = arcsAt(createFxQualityGovernor({ lowEndDevice: false }));
    const low = arcsAt(struggling());
    expect(low).toBeLessThan(full * 0.5);
    expect(low).toBeGreaterThan(0);
  });

  it("2D bombard: a spent budget still plays the impact marks, without particles", () => {
    const governor = exhausted();
    const fx = createBombardFx2D({ random: () => 0.5, reducedMotion: () => false, governor });
    fx.drain({ bombardFxQueue: [{ x: 0, y: 0, tiles: BOMBARD_TILES }] }, 0);
    expect(fx.liveCount()).toBe(1);
    expect(governor.stats().declinedEffects).toBe(1);
    const { ctx, arcs } = countingCtx();
    for (let t = 0; t <= 900; t += 16) fx.draw({ ctx, tileCenter: () => ({ sx: 0, sy: 0 }), size: 32, nowMs: t });
    expect(arcs()).toBeGreaterThan(0); // scorch, ring and flash of the hit tile
  });

  it("3D scripts: a spent budget keeps ground marks, and disposing the layer stops counting it", () => {
    let clock = 1000;
    const governor = exhausted();
    const fx = createFxScriptLayer(new Scene(), "test", { random: () => 0.5, reducedMotion: () => false, now: () => clock, governor });
    fx.spawn(0, 0, 0, fxArcaneBurst([0.5, 0.8, 1]));
    for (; clock <= 1300; clock += 16) fx.update(clock);
    expect(instances(fx.group)).toBe(0);
    expect(fx.group.children[0]!.children.filter((c) => c instanceof Mesh && !(c instanceof InstancedMesh)).length).toBe(2);

    const fresh = createFxQualityGovernor({ lowEndDevice: false });
    const counted = createFxScriptLayer(new Scene(), "test", { random: () => 0.5, reducedMotion: () => false, now: () => clock, governor: fresh });
    counted.spawn(0, 0, 0, fxArcaneBurst([0.5, 0.8, 1]));
    expect(fresh.liveParticles(clock)).toBeGreaterThan(0);
    counted.dispose();
    expect(fresh.liveParticles(clock)).toBe(0);
  });

  it("3D bombard: thins with quality and keeps its impact meshes on a spent budget", () => {
    const particlesAt = (governor: FxQualityGovernor): number => {
      const fx = createBombardFxLayer(new Scene(), undefined, { random: () => 0.5, reducedMotion: () => false, governor });
      fx.spawn(0, 0, 0, BOMBARD_TILES);
      const live = governor.liveParticles(performance.now());
      fx.dispose();
      return live;
    };
    const full = particlesAt(createFxQualityGovernor({ lowEndDevice: false }));
    expect(particlesAt(struggling())).toBeLessThan(full * 0.5);

    const governor = exhausted();
    const fx = createBombardFxLayer(new Scene(), undefined, { random: () => 0.5, reducedMotion: () => false, governor });
    fx.spawn(0, 0, 0, BOMBARD_TILES);
    const meshes: Mesh[] = [];
    fx.group.traverse((child) => {
      if (child instanceof Mesh && !(child instanceof InstancedMesh)) meshes.push(child);
    });
    expect(meshes.length).toBe(5); // scorch, plus ring and flash each with its darker underlay (fx-glow-mark-3d.ts)
    expect(governor.stats().declinedEffects).toBe(1);
  });
});
