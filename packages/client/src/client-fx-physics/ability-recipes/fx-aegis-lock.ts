import type { FxParticleSim } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxRandom, type FxScript } from "../fx-script.js";
import {
  AEGIS_APEX_SEC,
  AEGIS_CYAN,
  AEGIS_DEEP,
  AEGIS_FIELD_RADIUS,
  AEGIS_GOLD,
  AEGIS_ICE,
  AEGIS_TINT,
  AEGIS_WALL_SEC,
  AEGIS_WHITE,
  emitAegisDome
} from "./fx-aegis-lock-dome.js";

// Aegis Lock cast (aegisLockFxQueue): the moment the protective field locks
// over the whole 30-tile area. The long-lived field itself is only a thin
// boundary ring (client-map-3d-aegis-lock-fx); this one-shot shows the field
// forming, in the same cyan and ice-white with gold accents:
//
//   1. cast (0-0.4 s): a crystal flash and core burst on the caster's tile;
//   2. spread (0.3-1.55 s): a wave races out across the ground to the
//      perimeter, glints skimming along its front on every spoke;
//   3. rise (1.55-3.1 s): the perimeter flares into a wall of light and
//      streams of motes climb a flattened dome to meet at the apex;
//   4. settle (3.1-5.5 s): the dome lattice goes out top-down as glitter
//      drifts down, leaving the boundary ring layer.
//
// Phases 3-4 live in fx-aegis-lock-dome.ts.

const R = AEGIS_FIELD_RADIUS;
/** The spreading wave: a ground ring from WAVE_FROM tiles to the perimeter, eased out. */
const WAVE_AT = 0.3;
const WAVE_DUR = AEGIS_WALL_SEC - WAVE_AT;
const WAVE_FROM = 0.6;

/** Seconds until the wave ring (fxMarkFrame's ease-out growth) reaches radius r. */
const waveTime = (r: number): number => WAVE_AT + WAVE_DUR * (1 - Math.sqrt(Math.max(0, 1 - (r - WAVE_FROM) / (R - WAVE_FROM))));

/** The wave front's outward speed at radius r, tiles/s. */
const waveSpeed = (r: number): number => (2 * (R - WAVE_FROM) * Math.sqrt(Math.max(0, 1 - (r - WAVE_FROM) / (R - WAVE_FROM)))) / WAVE_DUR;

const emitCast = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  for (let i = 0, n = fxCount(6, density); i < n; i += 1) {
    sim.emit({ kind: "fire", x: 0, y: 0.3 + i * 0.15, z: 0, vx: 0, vy: fxBetween(rand, 0.4, 1.2), vz: 0, delay: i * 0.03, life: fxBetween(rand, 0.5, 0.75), size: fxBetween(rand, 0.4, 0.6), grow: 2, drag: 2.5, color: AEGIS_WHITE, colorEnd: AEGIS_DEEP, alpha: 0.75, collides: false });
  }
  // A shaft of crystal light shot straight up from the tile.
  for (let i = 0, n = fxCount(8, density); i < n; i += 1) {
    sim.emit({ kind: "spark", x: fxBetween(rand, -0.1, 0.1), y: 0.3, z: fxBetween(rand, -0.1, 0.1), vx: 0, vy: fxBetween(rand, 7, 12), vz: 0, delay: 0.02 + i * 0.02, life: 0.6, size: 0.3, grow: 0.5, drag: 2.2, color: i % 3 === 0 ? AEGIS_GOLD : AEGIS_WHITE, colorEnd: AEGIS_CYAN, collides: false });
  }
  // Crystal shards bursting out of the tile and tumbling down.
  for (let i = 0, n = fxCount(16, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 2, 4.5);
    sim.emit({
      kind: "debris",
      x: 0,
      y: 0.2,
      z: 0,
      vx: Math.cos(theta) * speed,
      vy: fxBetween(rand, 3, 6),
      vz: Math.sin(theta) * speed,
      delay: 0.05,
      life: fxBetween(rand, 1.3, 1.8),
      size: fxBetween(rand, 0.1, 0.16),
      gravity: 10,
      drag: 0.4,
      restitution: 0.4,
      friction: 0.4,
      spin: fxBetween(rand, -14, 14),
      color: fxHex("#a6e9ff"),
      colorEnd: fxHex("#5a9ed8"),
      collides: true
    });
  }
};

/** Glints riding the wave front out along every spoke, a normal-blend tint trailing them over the grass. */
const emitSpread = (sim: FxParticleSim, rand: FxRandom, density: FxDensity): void => {
  const spokes = fxCount(32, density);
  const samples = 8;
  const r0 = 2.5;
  const step = (R - r0) / (samples - 1);
  for (let s = 0; s < spokes; s += 1) {
    const theta = ((s + fxBetween(rand, -0.2, 0.2)) / spokes) * Math.PI * 2;
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    for (let j = 0; j < samples; j += 1) {
      const r = r0 + j * step;
      const next = Math.min(R, r + step);
      const at = waveTime(r);
      const speed = waveSpeed(r);
      // Overlapping links so each spoke reads as one streak running with the front.
      const life = Math.max(0.25, (waveTime(next) - at) * 2.2);
      sim.emit({ kind: "spark", x: cos * r, y: 0.25, z: sin * r, vx: cos * speed * 0.8, vy: 0, vz: sin * speed * 0.8, delay: at, life, size: 0.5 + 0.12 * (j / samples), grow: 0.6, drag: 1.5, color: j === samples - 1 || s % 8 === 0 ? AEGIS_GOLD : AEGIS_WHITE, colorEnd: AEGIS_CYAN, alpha: 0.95, collides: false });
      if (j % 4 === 2) {
        sim.emit({ kind: "smoke", x: cos * r, y: 0.15, z: sin * r, vx: cos * speed * 0.3, vy: 0.1, vz: sin * speed * 0.3, delay: at, life: 0.9, size: 0.9, grow: 1.8, drag: 2, color: AEGIS_TINT, colorEnd: fxMix(AEGIS_TINT, AEGIS_ICE, 0.5), alpha: 0.28 });
      }
    }
    // One crystal shard per spoke kicked up by the front as it passes.
    const kick = fxBetween(rand, 6, R - 3);
    sim.emit({
      kind: "debris",
      x: cos * kick,
      y: 0.15,
      z: sin * kick,
      vx: cos * fxBetween(rand, 1, 2.5),
      vy: fxBetween(rand, 2.5, 4.5),
      vz: sin * fxBetween(rand, 1, 2.5),
      delay: waveTime(kick),
      life: fxBetween(rand, 1, 1.4),
      size: fxBetween(rand, 0.12, 0.18),
      gravity: 10,
      drag: 0.4,
      restitution: 0.35,
      friction: 0.5,
      spin: fxBetween(rand, -12, 12),
      color: AEGIS_ICE,
      colorEnd: fxHex("#5a9ed8"),
      collides: true
    });
  }
};

export const AEGIS_LOCK_FX: FxScript = (sim, rand, density) => {
  emitCast(sim, rand, density);
  emitSpread(sim, rand, density);
  emitAegisDome(sim, rand, density);
  return {
    marks: [
      // 1. cast flash on the tile.
      { kind: "flash", x: 0, z: 0, atSec: 0, durationSec: 0.6, radius: 2.4, color: AEGIS_ICE, alpha: 0.4 },
      // 2. the wave: a crisp front plus a soft wash just behind it.
      { kind: "ring", x: 0, z: 0, atSec: WAVE_AT, durationSec: WAVE_DUR, fromRadius: WAVE_FROM, radius: R, width: 0.8, sustain: 0.7, color: AEGIS_ICE, alpha: 1 },
      { kind: "ring", x: 0, z: 0, atSec: WAVE_AT + 0.05, durationSec: WAVE_DUR, fromRadius: WAVE_FROM, radius: R - 0.6, width: 3, sustain: 0.5, color: AEGIS_DEEP, alpha: 0.35 },
      // 3. the perimeter locks: a bright band at the rim.
      { kind: "ring", x: 0, z: 0, atSec: AEGIS_WALL_SEC - 0.05, durationSec: 1.8, fromRadius: R - 0.6, radius: R + 0.2, width: 0.7, sustain: 0.4, color: AEGIS_CYAN, alpha: 0.85 },
      // Apex light falling on the ground, and an echo pulse out to the rim.
      { kind: "flash", x: 0, z: 0, atSec: AEGIS_APEX_SEC, durationSec: 0.9, radius: 8, color: AEGIS_ICE, alpha: 0.1 },
      { kind: "ring", x: 0, z: 0, atSec: AEGIS_APEX_SEC, durationSec: 1.4, fromRadius: 2, radius: R, width: 0.5, sustain: 0.3, color: AEGIS_CYAN, alpha: 0.6 }
    ]
  };
};
