import type { FxParticleSim, Rgb } from "./fx-particle-sim.js";

// Bombard impact choreography, shared by both map renderers. Each call
// scripts one tile's whole timeline into a particle sim using spawn delays:
//
//   1. a glowing shell streaks in from high up, trailing smoke;
//   2. on a hit it detonates: a fireball, a spray of sparks, and chunks of
//      rock thrown out that fall, bounce and tumble to rest, then a column of
//      smoke billows up;
//   3. on a miss it ploughs into open ground: a dirt geyser and dust, no fire.
//
// Tiles in one barrage land at slightly different moments so a 3x3 strike
// reads as a volley rather than one flat flash.

export type FxRandom = () => number;

export type BombardPalette = {
  /** Shell glow, sparks and shockwave ring. */
  readonly hot: Rgb;
  /** Fireball core and impact flash. */
  readonly flash: Rgb;
};

export const DEFAULT_BOMBARD_PALETTE: BombardPalette = { hot: [1, 0.4, 0.13], flash: [1, 0.67, 0.27] };

export type BombardTileScript = {
  /** Seconds from spawn until this tile's shell lands. */
  readonly impactDelaySec: number;
};

export type BombardDensity = {
  /** 1 = full effect; lower values thin every particle family (reduced motion, many simultaneous strikes). */
  readonly scale: number;
};

const SHELL_FLIGHT_SEC = 0.32;
const SHELL_HEIGHT = 3.2;
const SHELL_SIDE_OFFSET = 1.4;
const MAX_STAGGER_SEC = 0.26;
const SMOKE_COLUMN_PUFFS = 8;
const SMOKE_COLUMN_STAGGER_SEC = 0.06;
const SMOKE_COLUMN_MAX_LIFE_SEC = 3;

const ROCK: Rgb = [0.52, 0.46, 0.38];
const ROCK_DARK: Rgb = [0.3, 0.26, 0.22];
const DIRT: Rgb = [0.55, 0.42, 0.28];
const SMOKE_DARK: Rgb = [0.16, 0.15, 0.14];
const SMOKE_LIGHT: Rgb = [0.42, 0.4, 0.37];
const DUST: Rgb = [0.62, 0.55, 0.44];
const EMBER_END: Rgb = [0.35, 0.05, 0.02];

const between = (rand: FxRandom, min: number, max: number): number => min + (max - min) * rand();
const count = (base: number, density: BombardDensity): number => Math.max(1, Math.round(base * density.scale));
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const emitIncomingShell = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, landAt: number, palette: BombardPalette, density: BombardDensity): void => {
  const angle = between(rand, 0, Math.PI * 2);
  const startX = x + Math.cos(angle) * SHELL_SIDE_OFFSET;
  const startZ = z + Math.sin(angle) * SHELL_SIDE_OFFSET;
  const launchAt = Math.max(0, landAt - SHELL_FLIGHT_SEC);
  const flight = landAt - launchAt;
  const vx = (x - startX) / flight;
  const vy = -SHELL_HEIGHT / flight;
  const vz = (z - startZ) / flight;
  sim.emit({ kind: "fire", x: startX, y: SHELL_HEIGHT, z: startZ, vx, vy, vz, delay: launchAt, life: flight, size: 0.14, color: [1, 0.95, 0.8], colorEnd: palette.hot, collides: false });
  // Smoke trail: puffs left behind where the shell was at successive moments.
  const trail = count(7, density);
  for (let i = 0; i < trail; i += 1) {
    const f = (i + 0.5) / trail;
    sim.emit({
      kind: "smoke",
      x: startX + vx * flight * f,
      y: SHELL_HEIGHT + vy * flight * f,
      z: startZ + vz * flight * f,
      vx: between(rand, -0.05, 0.05),
      vy: 0.12,
      vz: between(rand, -0.05, 0.05),
      delay: launchAt + flight * f,
      life: between(rand, 0.6, 0.9),
      size: 0.08,
      grow: 3,
      drag: 1.5,
      color: SMOKE_LIGHT,
      alpha: 0.45
    });
  }
};

const emitDetonation = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, at: number, palette: BombardPalette, density: BombardDensity): void => {
  // Fireball: a few large additive blobs that swell and rise as they cool.
  for (let i = 0, n = count(6, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: x + between(rand, -0.08, 0.08),
      y: 0.12,
      z: z + between(rand, -0.08, 0.08),
      vx: between(rand, -0.5, 0.5),
      vy: between(rand, 0.6, 1.4),
      vz: between(rand, -0.5, 0.5),
      delay: at + i * 0.02,
      life: between(rand, 0.4, 0.7),
      size: between(rand, 0.26, 0.38),
      grow: 2.2,
      drag: 3,
      gravity: -0.8,
      color: palette.flash,
      colorEnd: mix(palette.hot, EMBER_END, 0.6),
      alpha: 0.65
    });
  }
  // Sparks: fast, bright, pulled down by gravity, bouncing once off the ground.
  for (let i = 0, n = count(20, density); i < n; i += 1) {
    const theta = between(rand, 0, Math.PI * 2);
    const speed = between(rand, 2.6, 5);
    const up = between(rand, 0.35, 0.95);
    sim.emit({
      kind: "spark",
      x,
      y: 0.08,
      z,
      vx: Math.cos(theta) * speed * (1 - up * 0.5),
      vy: speed * up,
      vz: Math.sin(theta) * speed * (1 - up * 0.5),
      delay: at,
      life: between(rand, 0.45, 0.9),
      size: between(rand, 0.045, 0.07),
      grow: 0.4,
      gravity: 7,
      drag: 1.2,
      restitution: 0.3,
      friction: 0.4,
      collides: true,
      color: [1, 0.95, 0.75],
      colorEnd: palette.hot
    });
  }
  emitRockBurst(sim, rand, x, z, at, count(12, density), 3.4, ROCK);
  // Smoke column: dark, slow, rising and spreading well after the flash.
  for (let i = 0, n = count(SMOKE_COLUMN_PUFFS, density); i < n; i += 1) {
    sim.emit({
      kind: "smoke",
      x: x + between(rand, -0.15, 0.15),
      y: 0.15,
      z: z + between(rand, -0.15, 0.15),
      vx: between(rand, -0.25, 0.25),
      vy: between(rand, 0.35, 0.8),
      vz: between(rand, -0.25, 0.25),
      delay: at + 0.08 + i * SMOKE_COLUMN_STAGGER_SEC,
      life: between(rand, 2.2, SMOKE_COLUMN_MAX_LIFE_SEC),
      size: between(rand, 0.22, 0.3),
      grow: 3,
      drag: 1.1,
      gravity: -0.15,
      color: SMOKE_DARK,
      colorEnd: SMOKE_LIGHT,
      alpha: 0.78
    });
  }
};

const emitRockBurst = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, at: number, n: number, power: number, tint: Rgb): void => {
  for (let i = 0; i < n; i += 1) {
    const theta = between(rand, 0, Math.PI * 2);
    const outward = between(rand, 0.8, 2);
    sim.emit({
      kind: "debris",
      x: x + between(rand, -0.06, 0.06),
      y: 0.1,
      z: z + between(rand, -0.06, 0.06),
      vx: Math.cos(theta) * outward,
      vy: between(rand, power * 0.7, power * 1.25),
      vz: Math.sin(theta) * outward,
      delay: at,
      life: between(rand, 1.8, 2.6),
      size: between(rand, 0.07, 0.12),
      gravity: 9,
      drag: 0.3,
      restitution: between(rand, 0.25, 0.45),
      friction: 0.35,
      spin: between(rand, -14, 14),
      color: mix(tint, ROCK_DARK, rand()),
      collides: true
    });
  }
};

const emitDirtGeyser = (sim: FxParticleSim, rand: FxRandom, x: number, z: number, at: number, density: BombardDensity): void => {
  emitRockBurst(sim, rand, x, z, at, count(9, density), 2.6, DIRT);
  for (let i = 0, n = count(6, density); i < n; i += 1) {
    const theta = between(rand, 0, Math.PI * 2);
    sim.emit({
      kind: "smoke",
      x,
      y: 0.08,
      z,
      vx: Math.cos(theta) * between(rand, 0.4, 0.9),
      vy: between(rand, 0.5, 1.1),
      vz: Math.sin(theta) * between(rand, 0.4, 0.9),
      delay: at + i * 0.03,
      life: between(rand, 1.2, 1.8),
      size: between(rand, 0.16, 0.24),
      grow: 2.6,
      drag: 2,
      gravity: 0.4,
      color: DUST,
      colorEnd: mix(DUST, SMOKE_LIGHT, 0.5),
      alpha: 0.6
    });
  }
};

/**
 * Scripts one bombarded tile into `sim`, centred on local (x, z) with the
 * ground at y = 0. Returns when the shell lands so the caller can sync its own
 * flash, shockwave ring and scorch mark to the same moment.
 */
export const scriptBombardTile = (
  sim: FxParticleSim,
  rand: FxRandom,
  x: number,
  z: number,
  outcome: "hit" | "miss",
  palette: BombardPalette = DEFAULT_BOMBARD_PALETTE,
  density: BombardDensity = { scale: 1 }
): BombardTileScript => {
  const impactDelaySec = SHELL_FLIGHT_SEC + between(rand, 0, MAX_STAGGER_SEC);
  emitIncomingShell(sim, rand, x, z, impactDelaySec, palette, density);
  if (outcome === "hit") emitDetonation(sim, rand, x, z, impactDelaySec, palette, density);
  else emitDirtGeyser(sim, rand, x, z, impactDelaySec, density);
  return { impactDelaySec };
};

/** Latest moment any bombard particle can still be alive, in seconds from spawn. */
export const BOMBARD_SCRIPT_MAX_SEC = SHELL_FLIGHT_SEC + MAX_STAGGER_SEC + 0.08 + (SMOKE_COLUMN_PUFFS - 1) * SMOKE_COLUMN_STAGGER_SEC + SMOKE_COLUMN_MAX_LIFE_SEC;

/** Hex "#rrggbb" to a linear-ish 0..1 triple for palettes built from the existing hex hit colours. */
export const hexToRgb = (hex: string): Rgb => {
  const value = Number.parseInt(hex.replace("#", ""), 16);
  if (!Number.isFinite(value)) return [1, 1, 1];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
};
