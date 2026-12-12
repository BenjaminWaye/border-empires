import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";

// Aegis Lock cast (aegisLockFxQueue): the moment the protective field locks.
// The long-lived stasis field itself is client-map-3d-aegis-lock-fx; this is
// only the cast, built from the same pale cyan:
//
//   1. gather: crystal shards rise out of a wide ring of ground and snap
//      inward, decelerating hard into place on a hemisphere over the tile so
//      a dome assembles out of them, each trailing a glint;
//   2. lock: every shard flares at once, a strong flash and a train of
//      shockwave rings sweep outward across the protected land;
//   3. fallout: the spent shards drop out of the dome, bounce and skid, and
//      glitter drifts down through where the dome stood.
//
// Shards snap in with air drag rather than a force field: launched toward
// their dome point at drag · distance, they come to rest exactly on it.

const LOCK_SEC = 1.05;
const DOME_RADIUS = 1.45;
const DOME_HEIGHT = 1.2;
const SNAP_DRAG = 6;

const AEGIS: Rgb = fxHex("#3fc8ff");
const AEGIS_LIGHT: Rgb = fxHex("#bff6ff");
const AEGIS_DEEP: Rgb = fxHex("#2a6dff");
const SHARD: Rgb = fxHex("#a6e9ff");
const SHARD_DARK: Rgb = fxHex("#5a9ed8");
const GOLD: Rgb = fxHex("#ffd88a");

type DomePoint = { readonly x: number; readonly y: number; readonly z: number };

/** Evenly spread points over the dome (a Fibonacci hemisphere), skipping the lowest band so none sit in the ground. */
const domePoints = (count: number): DomePoint[] => {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const points: DomePoint[] = [];
  for (let k = 0; k < count; k += 1) {
    const h = 0.12 + (0.88 * (k + 0.5)) / count;
    const ring = Math.sqrt(1 - h * h);
    const theta = k * golden;
    points.push({ x: Math.cos(theta) * ring * DOME_RADIUS, y: h * DOME_HEIGHT, z: Math.sin(theta) * ring * DOME_RADIUS });
  }
  return points;
};

const emitGather = (sim: FxParticleSim, rand: FxRandom, points: readonly DomePoint[]): void => {
  for (const [index, point] of points.entries()) {
    // Start on a wide ring of ground beyond the dome, under the shard's own bearing.
    const bearing = Math.atan2(point.z, point.x) + fxBetween(rand, -0.3, 0.3);
    const startRadius = fxBetween(rand, 2.6, 3.3);
    const sx = Math.cos(bearing) * startRadius;
    const sz = Math.sin(bearing) * startRadius;
    const delay = fxBetween(rand, 0, 0.35) + (index / points.length) * 0.1;
    // Fading only starts at the lock (the last 35% of a life), so the dome stands intact until then.
    const life = (LOCK_SEC - delay + 0.04) / 0.65;
    const velocity = { vx: (point.x - sx) * SNAP_DRAG, vy: (point.y - 0.05) * SNAP_DRAG, vz: (point.z - sz) * SNAP_DRAG };
    sim.emit({
      kind: "debris",
      x: sx,
      y: 0.05,
      z: sz,
      ...velocity,
      delay,
      life,
      size: fxBetween(rand, 0.11, 0.16),
      drag: SNAP_DRAG,
      spin: fxBetween(rand, -16, 16),
      color: fxMix(SHARD, SHARD_DARK, rand() * 0.6),
      colorEnd: AEGIS_LIGHT,
      collides: false
    });
    // A glowing halo riding each shard in and holding with it, so the dome shines.
    sim.emit({ kind: "spark", x: sx, y: 0.05, z: sz, ...velocity, delay, life: (LOCK_SEC - delay + 0.04) / 0.65, size: 0.2, grow: 1.1, drag: SNAP_DRAG, color: AEGIS_LIGHT, colorEnd: AEGIS, alpha: 0.6, collides: false });
  }
};

const emitLock = (sim: FxParticleSim, rand: FxRandom, points: readonly DomePoint[], density: FxDensity): void => {
  // Every shard flares as the field locks.
  for (const point of points) {
    sim.emit({ kind: "fire", x: point.x, y: point.y, z: point.z, vx: 0, vy: 0, vz: 0, delay: LOCK_SEC, life: 0.35, size: 0.16, grow: 0.5, color: AEGIS_LIGHT, colorEnd: AEGIS_DEEP, alpha: 0.8, collides: false });
  }
  // Central flare filling the dome.
  for (let i = 0, n = fxCount(5, density); i < n; i += 1) {
    sim.emit({
      kind: "fire",
      x: fxBetween(rand, -0.1, 0.1),
      y: 0.5 + i * 0.12,
      z: fxBetween(rand, -0.1, 0.1),
      vx: 0,
      vy: fxBetween(rand, 0.3, 0.8),
      vz: 0,
      delay: LOCK_SEC + i * 0.02,
      life: fxBetween(rand, 0.45, 0.65),
      size: fxBetween(rand, 0.32, 0.42),
      grow: 2,
      drag: 2,
      color: AEGIS,
      colorEnd: AEGIS_DEEP,
      alpha: 0.45,
      collides: false
    });
  }
  // Sparks shed outward from the dome's skin.
  for (let i = 0, n = fxCount(28, density); i < n; i += 1) {
    const point = points[Math.floor(rand() * points.length)] ?? { x: 0, y: DOME_HEIGHT, z: 0 };
    const length = Math.hypot(point.x, point.y, point.z) || 1;
    const speed = fxBetween(rand, 2, 4);
    sim.emit({
      kind: "spark",
      x: point.x,
      y: point.y,
      z: point.z,
      vx: (point.x / length) * speed,
      vy: (point.y / length) * speed,
      vz: (point.z / length) * speed,
      delay: LOCK_SEC,
      life: fxBetween(rand, 0.6, 1),
      size: fxBetween(rand, 0.05, 0.08),
      grow: 0.4,
      gravity: 6,
      drag: 1.4,
      restitution: 0.35,
      friction: 0.4,
      collides: true,
      color: i % 5 === 0 ? GOLD : AEGIS_LIGHT,
      colorEnd: AEGIS
    });
  }
};

const emitFallout = (sim: FxParticleSim, rand: FxRandom, points: readonly DomePoint[], density: FxDensity): void => {
  // The spent shards drop out of the dome, bounce and skid to rest.
  for (const point of points) {
    const length = Math.hypot(point.x, point.z) || 1;
    const push = fxBetween(rand, 0.3, 1.1);
    sim.emit({
      kind: "debris",
      x: point.x,
      y: point.y,
      z: point.z,
      vx: (point.x / length) * push,
      vy: fxBetween(rand, 0.2, 1.4),
      vz: (point.z / length) * push,
      delay: LOCK_SEC + 0.02,
      life: fxBetween(rand, 2, 2.8),
      size: fxBetween(rand, 0.08, 0.12),
      gravity: 9,
      drag: 0.3,
      restitution: fxBetween(rand, 0.35, 0.5),
      friction: 0.35,
      spin: fxBetween(rand, -14, 14),
      color: AEGIS_LIGHT,
      colorEnd: fxMix(SHARD, SHARD_DARK, 0.5),
      collides: true
    });
  }
  // Glitter drifting down through where the dome stood.
  for (let i = 0, n = fxCount(34, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const radius = Math.sqrt(rand()) * DOME_RADIUS;
    sim.emit({
      kind: "spark",
      x: Math.cos(theta) * radius,
      y: fxBetween(rand, 0.4, DOME_HEIGHT + 0.3),
      z: Math.sin(theta) * radius,
      vx: fxBetween(rand, -0.1, 0.1),
      vy: fxBetween(rand, -0.3, 0.1),
      vz: fxBetween(rand, -0.1, 0.1),
      delay: LOCK_SEC + fxBetween(rand, 0.1, 1.2),
      life: fxBetween(rand, 1, 1.7),
      size: fxBetween(rand, 0.04, 0.065),
      gravity: 0.5,
      drag: 1.5,
      color: i % 4 === 0 ? GOLD : AEGIS_LIGHT,
      colorEnd: AEGIS,
      collides: false
    });
  }
  // A thin cold haze left on the ground under the dome.
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2;
    sim.emit({
      kind: "smoke",
      x: Math.cos(theta) * 0.6,
      y: 0.1,
      z: Math.sin(theta) * 0.6,
      vx: Math.cos(theta) * 0.6,
      vy: 0.08,
      vz: Math.sin(theta) * 0.6,
      delay: LOCK_SEC + 0.1 + i * 0.02,
      life: fxBetween(rand, 1.8, 2.4),
      size: 0.24,
      grow: 2.6,
      drag: 1.2,
      color: fxHex("#d8f6ff"),
      colorEnd: fxHex("#8ab8cc"),
      alpha: 0.4
    });
  }
};

export const AEGIS_LOCK_FX: FxScript = (sim, rand, density) => {
  const points = domePoints(fxCount(26, density));
  emitGather(sim, rand, points);
  emitLock(sim, rand, points, density);
  emitFallout(sim, rand, points, density);
  return {
    marks: [
      { kind: "flash", x: 0, z: 0, atSec: 0.2, durationSec: LOCK_SEC - 0.2, radius: DOME_RADIUS, color: AEGIS_DEEP, alpha: 0.25 },
      { kind: "flash", x: 0, z: 0, atSec: LOCK_SEC, durationSec: 0.4, radius: DOME_RADIUS + 0.3, color: AEGIS, alpha: 0.45 },
      { kind: "ring", x: 0, z: 0, atSec: LOCK_SEC, durationSec: 0.6, radius: 2.6, color: AEGIS_LIGHT, alpha: 0.95 },
      { kind: "ring", x: 0, z: 0, atSec: LOCK_SEC + 0.1, durationSec: 0.9, radius: 4.2, color: AEGIS },
      { kind: "ring", x: 0, z: 0, atSec: LOCK_SEC + 0.22, durationSec: 1.2, radius: 6, color: AEGIS_DEEP, alpha: 0.7 }
    ]
  };
};
