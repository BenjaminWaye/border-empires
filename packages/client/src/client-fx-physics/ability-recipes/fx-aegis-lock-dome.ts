import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom } from "../fx-script.js";

// Aegis Lock cast, phases 3-4 (fx-aegis-lock.ts runs the cast and the spread):
//
//   3. rise: a wall of light flares round the whole perimeter, then streams
//      of motes climb meridian arcs of a flattened dome from the perimeter to
//      the apex, leaving a lattice of motes (meridians plus a few latitude
//      rings) behind them; the apex flashes when they meet;
//   4. settle: the lattice shimmers and goes out top-down while glitter
//      drifts down through it, leaving only the long-lived boundary ring
//      (client-map-3d-aegis-lock-fx).
//
// The dome is a paraboloid y = H·(1 − (r/R)²): flat enough (H ≪ R) to stay on
// camera and off the map, and exactly the path of a mote thrown from the rim
// at constant inward speed under constant gravity, so the climbing streams
// and the lattice they leave behind share one curve.

/** Protected radius in tiles; matches AEGIS_LOCK_FIELD_RADIUS_TILES (client-map-3d-fx-cast-overlays). */
export const AEGIS_FIELD_RADIUS = 30;
/** Dome apex height in tiles: a flattened dome, not a 30-tile hemisphere. */
export const AEGIS_DOME_HEIGHT = 9;
/** When the wave reaches the perimeter and the wall flares. */
export const AEGIS_WALL_SEC = 1.55;
/** When the meridian streams leave the rim, and how long they take to reach the apex. */
export const AEGIS_RISE_SEC = 1.8;
export const AEGIS_CLIMB_SEC = 1.3;
export const AEGIS_APEX_SEC = AEGIS_RISE_SEC + AEGIS_CLIMB_SEC;
/** Lattice goes out top-down: the apex at SETTLE_SEC, the rim SETTLE_SPREAD_SEC later. */
const SETTLE_SEC = 3.9;
const SETTLE_SPREAD_SEC = 1.1;

export const AEGIS_CYAN: Rgb = fxHex("#7fe6ff");
export const AEGIS_ICE: Rgb = fxHex("#bff6ff");
export const AEGIS_WHITE: Rgb = fxHex("#f2fdff");
export const AEGIS_DEEP: Rgb = fxHex("#2a9dff");
export const AEGIS_GOLD: Rgb = fxHex("#ffd88a");
/** Normal-blend tint laid under the additive glow so it reads over green ground. */
export const AEGIS_TINT: Rgb = fxHex("#3f9fc4");

const R = AEGIS_FIELD_RADIUS;
const H = AEGIS_DOME_HEIGHT;

/** Dome surface at climb fraction s (0 = rim, 1 = apex) along bearing theta. */
const domeAt = (theta: number, s: number): { x: number; y: number; z: number } => {
  const radius = R * (1 - s);
  return { x: Math.cos(theta) * radius, y: H * (1 - (1 - s) * (1 - s)), z: Math.sin(theta) * radius };
};

/** Seconds a lattice mote at height y stays alive, so the lattice goes out from the apex down. */
const latticeLife = (birthSec: number, y: number): number => {
  const outAt = SETTLE_SEC + (1 - y / H) * SETTLE_SPREAD_SEC;
  // Fading is the last 35% of a life; let it start just before outAt.
  return Math.max(0.6, (outAt + 0.3 - birthSec) / 0.9);
};

const emitWall = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const n = fxCount(36, density);
  for (let i = 0; i < n; i += 1) {
    const theta = ((i + rand() * 0.5) / n) * Math.PI * 2;
    const x = Math.cos(theta) * R;
    const z = Math.sin(theta) * R;
    const delay = AEGIS_WALL_SEC + fxBetween(rand, 0, 0.12);
    // A pale tint first so the flare reads over grass.
    sim.emit({ kind: "smoke", x, y: 0.4, z, vx: 0, vy: 0.4, vz: 0, delay, life: 1.4, size: 1.1, grow: 1.6, drag: 1.5, color: AEGIS_TINT, colorEnd: fxHex("#9fd8ea"), alpha: 0.32 });
    sim.emit({ kind: "fire", x, y: 0.6, z, vx: 0, vy: 1.4, vz: 0, delay, life: 0.8, size: 1.3, grow: 1.5, drag: 2, color: AEGIS_ICE, colorEnd: AEGIS_DEEP, alpha: 0.7, collides: false });
    // A tall streak of light shooting up out of the wall.
    sim.emit({ kind: "spark", x, y: 0.4, z, vx: 0, vy: fxBetween(rand, 7, 10), vz: 0, delay: delay + 0.05, life: 0.75, size: 0.5, grow: 0.4, drag: 2.4, color: AEGIS_WHITE, colorEnd: AEGIS_CYAN, alpha: 0.9, collides: false });
  }
};

/** One stream per meridian: a chain of bright head motes climbing the arc, each leaving a lattice mote. */
const emitMeridians = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, meridians: number): void => {
  const segments = 9;
  const slice = AEGIS_CLIMB_SEC / segments;
  for (let m = 0; m < meridians; m += 1) {
    const theta = (m / meridians) * Math.PI * 2;
    const start = AEGIS_RISE_SEC + fxBetween(rand, -0.08, 0.12);
    for (let k = 0; k < segments; k += 1) {
      const s0 = k / segments;
      const s1 = (k + 1) / segments;
      const a = domeAt(theta, s0);
      const b = domeAt(theta, s1);
      const birth = start + k * slice;
      // Head: one link of the climbing streak, overlapping the next.
      sim.emit({
        kind: "spark",
        x: a.x,
        y: a.y,
        z: a.z,
        vx: (b.x - a.x) / slice,
        vy: (b.y - a.y) / slice,
        vz: (b.z - a.z) / slice,
        delay: birth,
        life: slice * 3.2,
        size: 0.5 - 0.15 * s0,
        color: AEGIS_WHITE,
        colorEnd: m % 6 === 0 ? AEGIS_GOLD : AEGIS_ICE,
        alpha: 0.95,
        collides: false
      });
      // Lattice: a dimmer mote left where the head passed (skip the rim, the wall covers it).
      if (k === 0 || (density.scale < 0.6 && k % 2 === 1)) continue;
      sim.emit({
        kind: "spark",
        x: a.x,
        y: a.y,
        z: a.z,
        vx: 0,
        vy: 0,
        vz: 0,
        delay: birth + slice * 0.5,
        life: latticeLife(birth, a.y),
        size: 0.32,
        grow: 0.7,
        color: AEGIS_ICE,
        colorEnd: AEGIS_CYAN,
        alpha: 0.8,
        collides: false
      });
    }
  }
};

/** Latitude rings of the lattice, lighting up as the streams climb past them. */
const emitLatitudes = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (const s of [0.3, 0.55, 0.78]) {
    const radius = R * (1 - s);
    const n = fxCount(Math.round(radius * 1.5), density);
    const birth = AEGIS_RISE_SEC + s * AEGIS_CLIMB_SEC;
    for (let i = 0; i < n; i += 1) {
      const p = domeAt(((i + 0.5) / n) * Math.PI * 2, s);
      sim.emit({
        kind: "spark",
        x: p.x,
        y: p.y,
        z: p.z,
        vx: 0,
        vy: 0,
        vz: 0,
        delay: birth + fxBetween(rand, 0, 0.12),
        life: latticeLife(birth, p.y),
        size: 0.3,
        grow: 0.7,
        color: AEGIS_WHITE,
        colorEnd: AEGIS_CYAN,
        alpha: 0.6,
        collides: false
      });
    }
  }
};

const emitApex = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: H, z: 0, vx: 0, vy: 0.3, vz: 0, delay: AEGIS_APEX_SEC + i * 0.03, life: fxBetween(rand, 0.6, 0.9), size: 0.8 + i * 0.15, grow: 1.8, drag: 2, color: AEGIS_WHITE, colorEnd: i % 2 === 0 ? AEGIS_GOLD : AEGIS_DEEP, alpha: 0.45, collides: false });
  }
  // Sparks burst from the apex and slide down over the dome.
  for (let i = 0, n = fxCount(36, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 4, 9);
    sim.emit({
      kind: "spark",
      x: 0,
      y: H,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 0.5, 3),
      vz: Math.sin(theta) * speed,
      delay: AEGIS_APEX_SEC,
      life: fxBetween(rand, 0.8, 1.3),
      size: fxBetween(rand, 0.22, 0.34),
      grow: 0.5,
      gravity: 5,
      drag: 1.6,
      color: i % 4 === 0 ? AEGIS_GOLD : AEGIS_WHITE,
      colorEnd: AEGIS_CYAN,
      collides: false
    });
  }
};

const emitGlitter = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(90, density); i < n; i += 1) {
    const p = domeAt(fxBetween(rand, 0, Math.PI * 2), 1 - Math.sqrt(rand()));
    // Shed from the dome as it goes out above them, so the glitter also falls top-down.
    const delay = SETTLE_SEC - 0.2 + (1 - p.y / H) * SETTLE_SPREAD_SEC + fxBetween(rand, 0, 0.3);
    sim.emit({
      kind: "spark",
      x: p.x,
      y: p.y,
      z: p.z,
      vx: fxBetween(rand, -0.2, 0.2),
      vy: fxBetween(rand, -0.6, 0),
      vz: fxBetween(rand, -0.2, 0.2),
      delay,
      life: fxBetween(rand, 1.1, 1.7),
      size: fxBetween(rand, 0.16, 0.26),
      grow: 0.6,
      gravity: 1.2,
      drag: 1.2,
      color: i % 5 === 0 ? AEGIS_GOLD : AEGIS_ICE,
      colorEnd: fxMix(AEGIS_CYAN, AEGIS_DEEP, 0.4),
      collides: false
    });
  }
};

/** Phases 3-4: wall, meridian streams and lattice, apex flash, top-down fade and glitter. */
export const emitAegisDome = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  emitWall(sim, rand, density);
  emitMeridians(sim, rand, density, fxCount(36, density));
  emitLatitudes(sim, rand, density);
  emitApex(sim, rand, density);
  emitGlitter(sim, rand, density);
};
