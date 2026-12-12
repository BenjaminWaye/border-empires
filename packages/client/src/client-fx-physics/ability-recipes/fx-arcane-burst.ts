import type { Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxMix, type FxScript } from "../fx-script.js";

// Generic "a power just landed here" burst: a flash, a shockwave ring and a
// fountain of glowing motes that arc out and fall. Placeholder look for any
// ability that has no bespoke recipe yet, and a building block for ones that do.
export const fxArcaneBurst = (color: Rgb): FxScript => (sim, rand, density) => {
  const white: Rgb = [1, 1, 1];
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 1.2, 2.6);
    sim.emit({
      kind: "spark",
      x: 0,
      y: 0.1,
      z: 0,
      vx: Math.cos(theta) * speed * 0.6,
      vy: fxBetween(rand, 1.6, 3),
      vz: Math.sin(theta) * speed * 0.6,
      life: fxBetween(rand, 0.7, 1.2),
      size: fxBetween(rand, 0.04, 0.07),
      grow: 0.5,
      gravity: 4,
      drag: 1,
      restitution: 0.3,
      collides: true,
      color: fxMix(color, white, 0.6),
      colorEnd: color
    });
  }
  for (let i = 0, n = fxCount(4, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: 0.15, z: 0, vx: 0, vy: fxBetween(rand, 0.4, 0.9), vz: 0, delay: i * 0.04, life: 0.5, size: 0.25, grow: 2, drag: 2, color: fxMix(color, white, 0.4), colorEnd: color, alpha: 0.6 });
  }
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 0.25, radius: 0.55, color: fxMix(color, white, 0.5), alpha: 0.9 },
      { kind: "ring", x: 0, z: 0, atSec: 0.02, durationSec: 0.7, radius: 1.4, color }
    ]
  };
};
