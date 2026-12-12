import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";
import { emitAlongPath } from "./fx-siphon.js";

// Matterwright Retort recast of a resource tile (retortRecastFxQueue). The
// retort transmutes what the tile yields, so the cast takes the old matter
// apart and rains the new one down:
//
//   1. lift: chunks of the old deposit tear loose and float up, tumbling,
//      while white-gold motes orbit them like a crucible's stirring;
//   2. transmute: the chunks crush into a flash above the tile and a
//      shockwave washes over it;
//   3. recast: fragments in the new resource's colours rain down, bounce and
//      settle, with glittering sparks and a low mist of the new matter.
//
// Colours follow the bespoke layer in client-map-3d-retort-recast-fx. FARM
// is a golden yellow-green rather than leaf green, with more dark olive
// pieces among the fragments, so the new matter reads against grass.

export type RetortTargetResource = "FARM" | "UMBRITE" | "TITANIUM" | "GEMS";

type RetortPalette = {
  readonly primary: Rgb;
  readonly secondary: Rgb;
  readonly dark: Rgb;
  /** Share of recast fragments in the primary colour, and in the dark contrast shade (the rest are secondary). */
  readonly primaryShare?: number;
  readonly darkShare?: number;
  /** Colour the settling mist fades to; defaults to `dark`. */
  readonly mistEnd?: Rgb;
};

const PALETTE: Readonly<Record<RetortTargetResource, RetortPalette>> = {
  FARM: { primary: fxHex("#e2f04e"), secondary: fxHex("#ffc53a"), dark: fxHex("#4a3f12"), primaryShare: 0.45, darkShare: 0.25, mistEnd: fxHex("#a88a24") },
  UMBRITE: { primary: fxHex("#d2a45f"), secondary: fxHex("#78e0a0"), dark: fxHex("#4a3520") },
  TITANIUM: { primary: fxHex("#c7d2dc"), secondary: fxHex("#6f89a2"), dark: fxHex("#3a4552") },
  GEMS: { primary: fxHex("#71e9ff"), secondary: fxHex("#cc8cff"), dark: fxHex("#2a4a6a") }
};

const TRANSMUTE_SEC = 1.15;
const CRUCIBLE_Y = 1.3;

const WHITE: Rgb = [1, 1, 1];
const RETORT_GLOW: Rgb = fxHex("#dffaff");
const AMBER: Rgb = fxHex("#ffb347");
const OLD_MATTER: Rgb = fxHex("#7c7672");
const OLD_MATTER_DARK: Rgb = fxHex("#3a3634");

const emitLift = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  // Old matter: chunks rip loose, rise with a swirl and converge on the crucible point.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 0.4, 1.05);
    const x = Math.cos(theta) * radius;
    const z = Math.sin(theta) * radius;
    const delay = fxBetween(rand, 0, 0.35);
    const life = TRANSMUTE_SEC - delay + 0.08;
    const swirl = 0.8;
    sim.emit({
      kind: "debris",
      x,
      y: 0.08,
      z,
      vx: (-x * 0.85 - z * swirl) / life,
      vy: (CRUCIBLE_Y + fxBetween(rand, -0.25, 0.25) - 0.08) / life,
      vz: (-z * 0.85 + x * swirl) / life,
      delay,
      life,
      size: fxBetween(rand, 0.1, 0.15),
      spin: fxBetween(rand, -9, 9),
      color: fxMix(OLD_MATTER, OLD_MATTER_DARK, rand()),
      colorEnd: AMBER,
      collides: false
    });
  }
  // Grit shaken loose as they lift, falling back to the tile.
  for (let i = 0, n = fxCount(10, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * 0.4,
      y: 0.06,
      z: Math.sin(theta) * 0.4,
      vx: Math.cos(theta) * fxBetween(rand, 0.2, 0.7),
      vy: fxBetween(rand, 1.4, 2.4),
      vz: Math.sin(theta) * fxBetween(rand, 0.2, 0.7),
      delay: fxBetween(rand, 0, 0.4),
      life: fxBetween(rand, 1, 1.4),
      size: fxBetween(rand, 0.04, 0.06),
      gravity: 9,
      restitution: 0.3,
      friction: 0.5,
      spin: fxBetween(rand, -12, 12),
      color: OLD_MATTER_DARK,
      collides: true
    });
  }
  // The crucible: a heat glow gathering where the old matter is drawn together.
  for (let i = 0, n = fxCount(4, density); i < n; i += 1) {
    const delay = 0.3 + i * 0.12;
    sim.emit({ kind: "fire", x: 0, y: CRUCIBLE_Y, z: 0, vx: 0, vy: 0, vz: 0, delay, life: TRANSMUTE_SEC - delay + 0.06, size: 0.1, grow: 3, color: AMBER, colorEnd: RETORT_GLOW, alpha: 0.6, collides: false });
  }
  // Orbiting motes stirring the crucible.
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    const theta0 = (i / n) * Math.PI * 2;
    const r0 = fxBetween(rand, 0.8, 1.2);
    emitAlongPath(sim, {
      kind: "spark",
      at: (t) => {
        const theta = theta0 + t * Math.PI * 2.4;
        const radius = r0 * (1 - 0.75 * t * t);
        return { x: Math.cos(theta) * radius, y: 0.2 + (CRUCIBLE_Y - 0.2) * t, z: Math.sin(theta) * radius };
      },
      startSec: 0.1,
      durationSec: TRANSMUTE_SEC - 0.1,
      segments: fxCount(8, density),
      size: 0.1,
      color: (t) => fxMix(AMBER, RETORT_GLOW, t),
      alpha: 0.9
    });
  }
};

const emitTransmute = (sim: FxParticleSim, rand: FxRandom, palette: RetortPalette, density: FxDensity): void => {
  // The crucible flash: brief white-hot core cooling into the new matter's colour.
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.05, 0.05),
      y: CRUCIBLE_Y,
      z: fxBetween(rand, -0.05, 0.05),
      vx: fxBetween(rand, -0.5, 0.5),
      vy: fxBetween(rand, -0.3, 0.5),
      vz: fxBetween(rand, -0.5, 0.5),
      delay: TRANSMUTE_SEC + i * 0.025,
      life: fxBetween(rand, 0.35, 0.55),
      size: fxBetween(rand, 0.26, 0.36),
      grow: 2,
      drag: 3,
      color: i === 0 ? WHITE : fxMix(palette.primary, WHITE, 0.3),
      colorEnd: palette.primary,
      alpha: 0.75,
      collides: false
    });
  }
  // Sparks flung out of the flash, falling and bouncing off the tile.
  for (let i = 0, n = fxCount(24, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 1.8, 3.6);
    sim.emit({
      kind: "spark",
      x: 0,
      y: CRUCIBLE_Y,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, -0.5, 2.2),
      vz: Math.sin(theta) * speed,
      delay: TRANSMUTE_SEC,
      life: fxBetween(rand, 0.7, 1.1),
      size: fxBetween(rand, 0.05, 0.08),
      grow: 0.4,
      gravity: 6,
      drag: 1.2,
      restitution: 0.35,
      friction: 0.4,
      collides: true,
      color: fxMix(palette.secondary, WHITE, 0.4),
      colorEnd: palette.secondary
    });
  }
};

const emitRecast = (sim: FxParticleSim, rand: FxRandom, palette: RetortPalette, density: FxDensity): void => {
  // New matter rains down from above the flash, bouncing and tumbling to rest on the tile.
  for (let i = 0, n = fxCount(30, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = fxBetween(rand, 0.5, 1.6);
    const pick = rand();
    const primaryCut = palette.primaryShare ?? 0.55;
    const secondaryCut = 1 - (palette.darkShare ?? 0.1);
    sim.emit({
      kind: "debris",
      x: Math.cos(theta) * radius * 0.4,
      y: CRUCIBLE_Y + fxBetween(rand, 0, 0.6),
      z: Math.sin(theta) * radius * 0.4,
      vx: Math.cos(theta) * radius,
      vy: fxBetween(rand, 1, 3),
      vz: Math.sin(theta) * radius,
      delay: TRANSMUTE_SEC + 0.02 + fxBetween(rand, 0, 0.35),
      life: fxBetween(rand, 2, 2.7),
      size: fxBetween(rand, 0.08, 0.14),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.3, 0.5),
      friction: 0.35,
      spin: fxBetween(rand, -14, 14),
      color: pick < primaryCut ? palette.primary : pick < secondaryCut ? palette.secondary : fxMix(palette.dark, palette.primary, 0.35),
      collides: true
    });
  }
  // Glitter falling with the fragments.
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    sim.emit({
      kind: "spark",
      x: fxBetween(rand, -0.7, 0.7),
      y: CRUCIBLE_Y + fxBetween(rand, 0.2, 1),
      z: fxBetween(rand, -0.7, 0.7),
      vx: 0,
      vy: fxBetween(rand, -0.6, 0),
      vz: 0,
      delay: TRANSMUTE_SEC + fxBetween(rand, 0.1, 0.9),
      life: fxBetween(rand, 0.9, 1.4),
      size: fxBetween(rand, 0.04, 0.06),
      gravity: 1.2,
      drag: 1.5,
      color: fxMix(palette.primary, WHITE, 0.5),
      colorEnd: palette.primary,
      collides: false
    });
  }
  // Mist of the new matter settling over the tile.
  for (let i = 0, n = fxCount(9, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.3, 0.3);
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.2,
      y: 0.1,
      z: Math.sin(theta) * 0.2,
      vx: Math.cos(theta) * fxBetween(rand, 0.5, 0.9),
      vy: fxBetween(rand, 0.05, 0.25),
      vz: Math.sin(theta) * fxBetween(rand, 0.5, 0.9),
      delay: TRANSMUTE_SEC + 0.3 + i * 0.03,
      life: fxBetween(rand, 1.8, 2.5),
      size: fxBetween(rand, 0.2, 0.26),
      grow: 2.6,
      drag: 1.4,
      color: fxMix(palette.primary, WHITE, 0.25),
      colorEnd: palette.mistEnd ?? palette.dark,
      alpha: 0.45
    });
  }
};

export const retortRecastFx = (targetResource: RetortTargetResource): FxScript => {
  const palette = PALETTE[targetResource];
  return (sim, rand, density) => {
    emitLift(sim, rand, density);
    emitTransmute(sim, rand, palette, density);
    emitRecast(sim, rand, palette, density);
    return {
      marks: [
        { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: TRANSMUTE_SEC, radius: 0.7, color: AMBER, alpha: 0.3 },
        { kind: "flash", x: 0, z: 0, atSec: TRANSMUTE_SEC, durationSec: 0.45, radius: 0.85, color: fxMix(palette.primary, WHITE, 0.3), alpha: 0.85 },
        { kind: "ring", x: 0, z: 0, atSec: TRANSMUTE_SEC, durationSec: 0.7, radius: 1.8, color: palette.primary, alpha: 0.85 },
        { kind: "ring", x: 0, z: 0, atSec: TRANSMUTE_SEC + 0.12, durationSec: 0.9, radius: 2.4, color: palette.secondary, alpha: 0.6 }
      ]
    };
  };
};
