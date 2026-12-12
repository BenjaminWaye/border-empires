import type { FxParticleSim, Rgb } from "../fx-particle-sim.js";
import { fxBetween, fxCount, fxHex, fxMix, type FxDensity, type FxGroundMark, type FxRandom } from "../fx-script.js";
import { emitRailCharge, emitReactorCharge } from "./fx-siege-beam-charge.js";
import { emitImpact, UMBRITE, type ImpactSpec, type Vec3 } from "./fx-siege-fire-parts.js";

// Beam strikes for the two siege towers (fx-siege-fire.ts dispatches here).
// The towers carry aether emitters, not guns, so they fire a lance of light:
// a charge stage at the emitter (fx-siege-beam-charge.ts: the Siege Tower's
// split rails, the Dread Tower's reactor core and sky column), then a beam
// slug discharges to the target, a beam burns the ground while it is on, and
// the strike pops when it cuts out.
//
// The sim draws round glows, not lines, so a beam is built from particles:
//   - core: a fast stream of small bright glows flying emitter -> target,
//     spaced closer than their size so they merge into one solid line (the
//     stream also gives the beam a front when it fires and a tail when it cuts);
//   - halo: wider, fainter glows standing along the line, re-lit every few
//     frames with random strength so the beam flickers;
//   - underlay: dark normal-blend smoke along the line, so the additive glow
//     still reads as violet over bright green ground instead of washing out.
// Colours follow the tower models' beam swatches (client-map-3d-siege-tower-palette.ts).

export type BeamTier = "SIEGE_TOWER" | "DREAD_TOWER";

type BeamLook = {
  readonly chargeSec: number;
  readonly durationSec: number;
  /** Stream speed, tiles/s: sets how long the beam front takes to cross. */
  readonly speed: number;
  readonly coreSize: number;
  /** Sideways offsets of parallel core streams (two = the Dread Tower's double core). */
  readonly cores: readonly number[];
  readonly coreSpacing: number;
  readonly haloSize: number;
  readonly haloSpacing: number;
  readonly haloAlpha: number;
  /** Peak sideways sweep of the beam's ground point, tiles. */
  readonly sweep: number;
  readonly wobble: number;
  readonly shedSparks: number;
  readonly burnSparks: number;
  readonly core: Rgb;
  readonly bright: Rgb;
  readonly violet: Rgb;
  readonly deep: Rgb;
  readonly finale: ImpactSpec;
};

const WHITE: Rgb = [1, 1, 1];

const LOOKS: Readonly<Record<BeamTier, BeamLook>> = {
  SIEGE_TOWER: {
    chargeSec: 0.5, durationSec: 0.8, speed: 22, coreSize: 0.085, cores: [0], coreSpacing: 0.13,
    haloSize: 0.26, haloSpacing: 0.28, haloAlpha: 0.6, sweep: 0.08, wobble: 0.04, shedSparks: 26, burnSparks: 34,
    core: fxHex("#c8f6ff"), bright: fxHex("#2fd6ff"), violet: fxHex("#a85cff"), deep: fxHex("#2a0f5c"),
    finale: { power: 0.75, rocks: 8, bounce: [0.25, 0.45], shards: 6, smoke: 5, smokeLifeSec: 2.4 }
  },
  DREAD_TOWER: {
    chargeSec: 1.05, durationSec: 1.25, speed: 24, coreSize: 0.12, cores: [-0.07, 0.07], coreSpacing: 0.17,
    haloSize: 0.42, haloSpacing: 0.34, haloAlpha: 0.7, sweep: 0.42, wobble: 0.09, shedSparks: 50, burnSparks: 52,
    core: fxHex("#fff0fb"), bright: fxHex("#ff9cf0"), violet: fxHex("#ff41d9"), deep: fxHex("#3a0d52"),
    finale: { power: 2.6, rocks: 56, bounce: [0.4, 0.62], shards: 30, smoke: 18, smokeLifeSec: 4.4 }
  }
};

/** Charge and beam length of a tower's strike, for the models' firing reaction (client-siege-fire-animation/). */
export const siegeBeamTiming = (tier: BeamTier): { readonly chargeSec: number; readonly durationSec: number } => ({
  chargeSec: LOOKS[tier].chargeSec,
  durationSec: LOOKS[tier].durationSec
});

/** Eruption where the Dread beam first touches the ground. */
const DREAD_CONTACT: ImpactSpec = { power: 1.5, rocks: 22, bounce: [0.35, 0.55], shards: 12, smoke: 6, smokeLifeSec: 3 };

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

type BeamPath = { readonly from: Vec3; readonly to: (u: number) => Vec3; readonly fireAt: number };

/** The lance itself: core stream(s), flickering halo, dark underlay, lens glare and sparks shed along the line. */
const emitBeam = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, look: BeamLook, path: BeamPath, scale: number): void => {
  const { from: m, fireAt } = path;
  const end0 = path.to(0.5);
  const d = sub(end0, m);
  const len = Math.hypot(d.x, d.y, d.z) || 1;
  const travel = len / look.speed;
  const flat = Math.hypot(d.x, d.z);
  const side: Vec3 = flat > 1e-4 ? { x: -d.z / flat, y: 0, z: d.x / flat } : { x: 1, y: 0, z: 0 };
  const dur = look.durationSec;
  for (const offset of look.cores) {
    const n = fxCount((dur * look.speed) / look.coreSpacing, density);
    for (let i = 0; i < n; i += 1) {
      const u = i / n;
      const to = path.to(u);
      const a = { x: m.x + side.x * offset * 0.4, y: m.y, z: m.z + side.z * offset * 0.4 };
      const b = { x: to.x + side.x * offset, y: to.y, z: to.z + side.z * offset };
      sim.emit({
        kind: "fire", x: a.x, y: a.y, z: a.z, vx: (b.x - a.x) / travel, vy: (b.y - a.y) / travel, vz: (b.z - a.z) / travel,
        delay: fireAt + u * dur, life: travel, size: look.coreSize * scale * fxBetween(rand, 0.85, 1.15),
        color: rand() < 0.15 ? WHITE : look.core, colorEnd: look.bright, alpha: 0.9, collides: false
      });
    }
  }
  // The slug: a white-hot head (with a short tapering tail) riding the beam front to the target.
  for (let k = 0; k < 4; k += 1) {
    const to = path.to(0);
    sim.emit({
      kind: "fire", x: m.x, y: m.y, z: m.z, vx: (to.x - m.x) / travel, vy: (to.y - m.y) / travel, vz: (to.z - m.z) / travel,
      delay: fireAt + k * 0.012, life: travel, size: look.coreSize * scale * (2.6 - k * 0.5), color: WHITE, colorEnd: look.core, alpha: 1, collides: false
    });
  }
  // Halo and underlay: standing glows along the line, lit as the front passes and re-lit with random strength.
  const stations = Math.max(3, Math.round(len / look.haloSpacing));
  const gen = 0.1;
  const gens = fxCount(dur / gen, density);
  for (let s = 0; s < stations; s += 1) {
    const f = (s + 0.5) / stations;
    for (let g = 0; g < gens; g += 1) {
      const u = g / gens;
      const p = lerp(m, path.to(u), f);
      const at = fireAt + f * travel + u * dur;
      const surge = rand() < 0.15 ? 1.35 : 1;
      sim.emit({
        kind: "spark", x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, delay: at, life: (dur / gens) * 2.4,
        size: look.haloSize * scale * fxBetween(rand, 0.8, 1.1) * surge, grow: 1.15,
        color: fxMix(look.violet, look.bright, rand() * 0.25), colorEnd: look.violet, alpha: look.haloAlpha * fxBetween(rand, 0.6, 1) * surge, collides: false
      });
    }
    for (let g = 0, n = fxCount(3, density); g < n; g += 1) {
      const u = (g + 0.5) / n;
      const p = lerp(m, path.to(u), f);
      sim.emit({
        kind: "smoke", x: p.x, y: p.y, z: p.z, vx: 0, vy: 0.04, vz: 0, delay: fireAt + f * travel + (g / n) * dur,
        life: dur / n + 0.25, size: look.haloSize * scale * 1.05, grow: 1.3, color: look.deep, alpha: 0.55, collides: false
      });
    }
  }
  // Lens glare while the beam runs.
  for (let g = 0, n = fxCount(dur / 0.1, density); g < n; g += 1) {
    sim.emit({
      kind: "fire", x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, delay: fireAt + (g / n) * dur, life: 0.2,
      size: look.haloSize * scale * fxBetween(rand, 0.9, 1.3), grow: 0.8, color: look.core, colorEnd: look.violet, alpha: 0.8, collides: false
    });
  }
  // Sparks shed off the beam: they peel away sideways, fall and skip on the ground.
  for (let i = 0, n = fxCount(look.shedSparks, density); i < n; i += 1) {
    const u = rand();
    const f = fxBetween(rand, 0.15, 0.95);
    const p = lerp(m, path.to(u), f);
    const kick = fxBetween(rand, -1.4, 1.4);
    sim.emit({
      kind: "spark", x: p.x, y: p.y, z: p.z,
      vx: side.x * kick + fxBetween(rand, -0.3, 0.3), vy: fxBetween(rand, -0.2, 0.8), vz: side.z * kick + fxBetween(rand, -0.3, 0.3),
      delay: fireAt + f * travel + u * dur, life: fxBetween(rand, 0.4, 0.9), size: fxBetween(rand, 0.035, 0.055), grow: 0.4,
      gravity: 6, drag: 0.8, restitution: 0.35, friction: 0.4, collides: true, color: look.core, colorEnd: look.violet
    });
  }
};

/** Burn point while the beam is on: molten glow, sparks spraying and bouncing, scorched smoke and glowing fragments. */
const emitBurn = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, look: BeamLook, path: BeamPath, contactAt: number, heavy: boolean, viewScale: number): FxGroundMark[] => {
  const dur = look.durationSec;
  const scale = (heavy ? 1.7 : 1) * viewScale;
  for (let g = 0, n = fxCount(dur / 0.08, density); g < n; g += 1) {
    const u = g / n;
    const p = path.to(u);
    // Dark scorch underneath the glow (normal blend) so the molten colour reads on any ground.
    if (g % 3 === 0) {
      sim.emit({ kind: "smoke", x: p.x, y: 0.05, z: p.z, vx: 0, vy: 0, vz: 0, delay: contactAt + u * dur, life: 0.5, size: 0.3 * scale, grow: 1.3, color: [0.1, 0.05, 0.12], alpha: 0.6, collides: false });
    }
    sim.emit({
      kind: "fire", x: p.x + fxBetween(rand, -0.04, 0.04), y: 0.1, z: p.z + fxBetween(rand, -0.04, 0.04),
      vx: 0, vy: fxBetween(rand, 0.2, 0.6), vz: 0, delay: contactAt + u * dur, life: 0.22,
      size: fxBetween(rand, 0.2, 0.28) * scale, grow: 1.4, color: g % 3 === 0 ? WHITE : look.bright, colorEnd: look.violet, alpha: 0.8, collides: false
    });
  }
  for (let i = 0, n = fxCount(look.burnSparks, density); i < n; i += 1) {
    const u = rand();
    const p = path.to(u);
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const speed = fxBetween(rand, 1.6, 3.6) * Math.sqrt(heavy ? 1.7 : 1);
    sim.emit({
      kind: "spark", x: p.x, y: 0.1, z: p.z, vx: Math.cos(theta) * speed * 0.7, vy: speed * fxBetween(rand, 0.5, 1), vz: Math.sin(theta) * speed * 0.7,
      delay: contactAt + u * dur, life: fxBetween(rand, 0.5, 1), size: fxBetween(rand, 0.045, 0.07), grow: 0.4, gravity: 7, drag: 1,
      restitution: 0.4, friction: 0.4, collides: true, color: rand() < 0.4 ? WHITE : look.bright, colorEnd: look.violet
    });
  }
  for (let i = 0, n = fxCount(heavy ? 14 : 7, density); i < n; i += 1) {
    const u = rand();
    const p = path.to(u);
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const out = fxBetween(rand, 0.6, 1.6) * (heavy ? 1.7 : 1);
    sim.emit({
      kind: "spark", x: p.x, y: 0.1, z: p.z, vx: Math.cos(theta) * out, vy: fxBetween(rand, 1.8, 3.2), vz: Math.sin(theta) * out,
      delay: contactAt + u * dur, life: fxBetween(rand, 1.2, 1.9), size: fxBetween(rand, 0.06, 0.085), grow: 0.5, gravity: 9, drag: 0.3,
      restitution: 0.5, friction: 0.3, collides: true, color: UMBRITE.flash, colorEnd: UMBRITE.deep
    });
  }
  for (let i = 0, n = fxCount(heavy ? 10 : 6, density); i < n; i += 1) {
    const u = (i + 0.5) / n;
    const p = path.to(u);
    sim.emit({
      kind: "smoke", x: p.x + fxBetween(rand, -0.1, 0.1), y: 0.15, z: p.z + fxBetween(rand, -0.1, 0.1),
      vx: fxBetween(rand, -0.15, 0.15), vy: fxBetween(rand, 0.4, 0.8), vz: fxBetween(rand, -0.15, 0.15),
      delay: contactAt + u * dur, life: fxBetween(rand, 1.6, 2.4), size: 0.16 * scale, grow: 3, drag: 0.9, gravity: -0.1,
      color: UMBRITE.smokeDark, colorEnd: fxMix(UMBRITE.smokeLight, look.violet, 0.15), alpha: 0.65
    });
  }
  const mid = path.to(0.5);
  return [{ kind: "flash", x: mid.x, z: mid.z, atSec: contactAt, durationSec: dur, radius: (heavy ? 0.8 : 0.45) + look.sweep, color: look.violet, alpha: heavy ? 0.35 : 0.3 }];
};

/** Dread Tower aftermath: a second, wider shockwave and low purple smoke that rolls outward and lingers. */
const emitDreadAftermath = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, x: number, z: number, at: number): FxGroundMark[] => {
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.15, 0.15);
    const s = fxBetween(rand, 1.6, 2.6);
    sim.emit({
      kind: "smoke", x: x + Math.cos(theta) * 0.3, y: 0.12, z: z + Math.sin(theta) * 0.3,
      vx: Math.cos(theta) * s, vy: fxBetween(rand, 0.05, 0.25), vz: Math.sin(theta) * s,
      delay: at + 0.1, life: fxBetween(rand, 3, 4.2), size: 0.26, grow: 3.6, drag: 1.4,
      color: UMBRITE.hot, colorEnd: UMBRITE.smokeDark, alpha: 0.5
    });
  }
  return [
    { kind: "ring", x, z, atSec: at + 0.12, durationSec: 1.2, radius: 5.4, color: UMBRITE.hot, alpha: 0.65 },
    { kind: "flash", x, z, atSec: at + 0.05, durationSec: 1.6, radius: 1.6, color: UMBRITE.hot, alpha: 0.35 }
  ];
};

export type BeamStrikeOptions = {
  /** The emitter in script space (Siege Tower fork mouth, Dread Tower core); undefined when the tower is unknown. */
  readonly emitter?: Vec3 | undefined;
  /** When the charge starts. */
  readonly startAt: number;
  readonly view: "3d" | "2d";
};

/** Per-view sizes. The 2D map draws hard round glows lifted up the screen, so they run smaller and lower. */
const VIEW = {
  "3d": { scale: 1, halfGap: 0.05, offscreenY: 7, skyHeight: 2.6, ringRadii: [0.2, 0.25, 0.3, 0.35] },
  "2d": { scale: 0.7, halfGap: 0.06, offscreenY: 4, skyHeight: 1.6, ringRadii: [0.24, 0.3, 0.36, 0.42] }
} as const;

/**
 * One tower beam strike on the target tile (script origin). With no known
 * emitter the beam comes down steeply from off-screen with no charge.
 */
export const emitSiegeBeamStrike = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, tier: BeamTier, options: BeamStrikeOptions): FxGroundMark[] => {
  const look = LOOKS[tier];
  const view = VIEW[options.view];
  const heavy = tier === "DREAD_TOWER";
  const lens = options.emitter;
  const from = lens ?? { x: -0.9, y: view.offscreenY, z: -0.6 };
  const flat = Math.hypot(from.x, from.z);
  // Sweep across the beam's line (sideways to the tower), with a fast wobble on top.
  const sx = flat > 1e-4 ? -from.z / flat : 1;
  const sz = flat > 1e-4 ? from.x / flat : 0;
  const to = (u: number): Vec3 => {
    const off = look.sweep * (u * 2 - 1) + look.wobble * Math.sin(u * 31);
    return { x: sx * off, y: 0.08, z: sz * off };
  };
  const start = lens ? options.startAt + look.chargeSec : 0.05;
  const colors = { core: look.core, bright: look.bright, violet: look.violet, deep: look.deep };
  if (lens && heavy) {
    emitReactorCharge(sim, rand, density, colors, { core: lens, chargeSec: look.chargeSec, fireAt: start, skyHeight: view.skyHeight, ringRadii: view.ringRadii, scale: view.scale });
  } else if (lens) {
    const d = sub(to(0), lens);
    const len = Math.hypot(d.x, d.y, d.z) || 1;
    const dir = { x: d.x / len, y: d.y / len, z: d.z / len };
    const side = flat > 1e-4 ? { x: sx, y: 0, z: sz } : { x: 1, y: 0, z: 0 };
    // Channel and breech lengths from the open artillery accelerator (local z 0.037..0.34 and -0.26, x1.05 scale).
    emitRailCharge(sim, rand, density, colors, {
      muzzle: lens, dir, side, channelLen: 0.31, projectLen: 0.45, breechBack: 0.6, halfGap: view.halfGap,
      chargeSec: look.chargeSec, fireAt: start, scale: view.scale
    });
  }
  const path: BeamPath = { from, to, fireAt: start };
  emitBeam(sim, rand, density, look, path, view.scale);
  const len = Math.hypot(from.x, from.y - 0.08, from.z);
  const contactAt = start + len / look.speed;
  const endAt = contactAt + look.durationSec;
  const marks = emitBurn(sim, rand, density, look, path, contactAt, heavy, view.scale);
  if (heavy) marks.push(...emitImpact(sim, rand, density, to(0).x, to(0).z, contactAt, DREAD_CONTACT));
  // The pop as the beam cuts out.
  const last = to(1);
  marks.push(...emitImpact(sim, rand, density, last.x, last.z, endAt, look.finale));
  if (heavy) marks.push(...emitDreadAftermath(sim, rand, density, last.x, last.z, endAt));
  return marks;
};
