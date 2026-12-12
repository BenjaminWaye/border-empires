import type { SiegeBatteryVariant } from "@border-empires/shared";
import type { FxParticleSim } from "../fx-particle-sim.js";
import { fxBetween, fxCount, type FxDensity, type FxGroundMark, type FxRandom, type FxScript } from "../fx-script.js";
import { emitImpact, emitMuzzleBlast, emitShell, solveShellArc, UMBRITE, type ImpactSpec, type Vec3 } from "./fx-siege-fire-parts.js";

// What a siege structure firing on a battle looks like (queued by
// triggerSiegeBombardmentForNewBattle in client-siege-bombardment.ts and
// played by both map renderers). Scripts are centred on the TARGET tile; the
// firing structure sits at `source` tiles away. Each tier escalates:
//
//   Siege Battery: one heavy shell lobbed from the cannon.
//   Siege Tower:   a staggered three-shell volley that lands in a spread.
//   Dread Tower:   the emitter charges, then hurls one huge Umbrite payload
//                  that lands with a double shockwave, throws a field of
//                  bouncing rock and glowing shards, and leaves purple smoke.
//
// With no known source (the structure is gone or out of view) only an
// incoming shell and the tier's impact play.

export type SiegeFireTier = SiegeBatteryVariant;

/** Firing structure relative to the target, in tiles (already wrapped to the shortest way round). */
export type SiegeFireSource = { readonly dx: number; readonly dy: number };

export type SiegeFireView = "3d" | "2d";

/**
 * Muzzle height above the ground, in tiles. 3D matches the models (the
 * battery's cannon mouth, the towers' emitters in client-map-3d-siege-tower-pieces.ts);
 * the 2D map draws height as a lift up the screen, so its towers fire from
 * just above their sprites instead.
 */
const MUZZLE_HEIGHT: Readonly<Record<SiegeFireView, Readonly<Record<SiegeFireTier, number>>>> = {
  "3d": { SIEGE_BATTERY: 0.62, SIEGE_TOWER: 2.02, DREAD_TOWER: 3.4 },
  "2d": { SIEGE_BATTERY: 0.35, SIEGE_TOWER: 0.6, DREAD_TOWER: 0.8 }
};
/** How far forward of the structure's tile centre the muzzle sits, toward the target. */
const MUZZLE_FORWARD: Readonly<Record<SiegeFireTier, number>> = { SIEGE_BATTERY: 0.55, SIEGE_TOWER: 0.2, DREAD_TOWER: 0.2 };
/** Beat between the aim override turning the model and the first shot. */
const FIRE_DELAY_SEC = 0.18;

const BATTERY_IMPACT: ImpactSpec = { power: 1, rocks: 14, bounce: [0.25, 0.45], shards: 4, smoke: 8, smokeLifeSec: 2.8 };
const TOWER_IMPACT: ImpactSpec = { power: 0.8, rocks: 10, bounce: [0.25, 0.45], shards: 4, smoke: 5, smokeLifeSec: 2.6 };
const DREAD_IMPACT: ImpactSpec = { power: 2.6, rocks: 56, bounce: [0.4, 0.62], shards: 30, smoke: 20, smokeLifeSec: 4.4 };

/** `barrel`: sideways offset of the firing muzzle, so a volley visibly leaves from separate barrels. */
type Shot = { readonly launchAt: number; readonly toX: number; readonly toZ: number; readonly barrel?: number };

const muzzleFor = (tier: SiegeFireTier, view: SiegeFireView, source: SiegeFireSource, rise: number, barrel: number): Vec3 => {
  const len = Math.hypot(source.dx, source.dy);
  // A structure standing on the battle tile itself fires "south", matching the model's default pose.
  const fx = len > 1e-6 ? -source.dx / len : 0;
  const fz = len > 1e-6 ? -source.dy / len : 1;
  const forward = MUZZLE_FORWARD[tier];
  return { x: source.dx + fx * forward - fz * barrel, y: MUZZLE_HEIGHT[view][tier] + rise, z: source.dy + fz * forward + fx * barrel };
};

const flightSecFor = (tier: SiegeFireTier, muzzle: Vec3, toX: number, toZ: number): number => {
  const dist = Math.hypot(toX - muzzle.x, toZ - muzzle.z);
  if (tier === "DREAD_TOWER") return 0.95 + dist * 0.09;
  if (tier === "SIEGE_TOWER") return 0.6 + dist * 0.07;
  return 0.7 + dist * 0.08;
};

const GRAVITY: Readonly<Record<SiegeFireTier, number>> = { SIEGE_BATTERY: 10, SIEGE_TOWER: 8, DREAD_TOWER: 7 };

/** Dread Tower charge: Umbrite motes swirl in to the emitter and a glow swells before the shot. */
const emitDreadCharge = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, m: Vec3, fireAt: number): void => {
  const chargeSec = 0.55;
  for (let i = 0, n = fxCount(22, density); i < n; i += 1) {
    const theta = fxBetween(rand, 0, Math.PI * 2);
    const r = fxBetween(rand, 0.7, 1.2);
    const startAt = fxBetween(rand, 0, chargeSec * 0.6);
    const life = fireAt - startAt;
    const ox = Math.cos(theta) * r;
    const oy = fxBetween(rand, -0.5, 0.6);
    const oz = Math.sin(theta) * r;
    sim.emit({
      kind: "spark", x: m.x + ox, y: m.y + oy, z: m.z + oz, vx: -ox / life, vy: -oy / life, vz: -oz / life,
      delay: startAt, life, size: fxBetween(rand, 0.04, 0.07), grow: 1.4, color: UMBRITE.hot, colorEnd: UMBRITE.core, alpha: 0.9
    });
  }
  sim.emit({ kind: "fire", x: m.x, y: m.y, z: m.z, vx: 0, vy: 0, vz: 0, delay: fireAt - chargeSec, life: chargeSec + 0.05, size: 0.12, grow: 3.4, color: UMBRITE.hot, colorEnd: UMBRITE.core, alpha: 0.8 });
};

const shotsFor = (tier: SiegeFireTier, rand: FxRandom): Shot[] => {
  if (tier === "SIEGE_TOWER") {
    return [0, 1, 2].map((i) => {
      const theta = fxBetween(rand, 0, Math.PI * 2);
      const r = i === 0 ? fxBetween(rand, 0, 0.2) : fxBetween(rand, 0.55, 0.95);
      return { launchAt: FIRE_DELAY_SEC + i * 0.17, toX: Math.cos(theta) * r, toZ: Math.sin(theta) * r, barrel: (i - 1) * 0.16 };
    });
  }
  if (tier === "DREAD_TOWER") return [{ launchAt: FIRE_DELAY_SEC + 0.5, toX: 0, toZ: 0 }];
  return [{ launchAt: FIRE_DELAY_SEC, toX: 0, toZ: 0 }];
};

const impactSpecFor = (tier: SiegeFireTier): ImpactSpec => (tier === "DREAD_TOWER" ? DREAD_IMPACT : tier === "SIEGE_TOWER" ? TOWER_IMPACT : BATTERY_IMPACT);

const shellSizeFor = (tier: SiegeFireTier): number => (tier === "DREAD_TOWER" ? 0.26 : tier === "SIEGE_TOWER" ? 0.1 : 0.13);

/** Extra Dread Tower aftermath: a second, wider shockwave and low purple smoke that rolls outward and lingers. */
const emitDreadAftermath = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, at: number): FxGroundMark[] => {
  for (let i = 0, n = fxCount(18, density); i < n; i += 1) {
    const theta = (i / n) * Math.PI * 2 + fxBetween(rand, -0.15, 0.15);
    const s = fxBetween(rand, 1.6, 2.6);
    sim.emit({
      kind: "smoke", x: Math.cos(theta) * 0.3, y: 0.12, z: Math.sin(theta) * 0.3,
      vx: Math.cos(theta) * s, vy: fxBetween(rand, 0.05, 0.25), vz: Math.sin(theta) * s,
      delay: at + 0.1, life: fxBetween(rand, 3, 4.2), size: 0.26, grow: 3.6, drag: 1.4,
      color: UMBRITE.hot, colorEnd: UMBRITE.smokeDark, alpha: 0.5
    });
  }
  return [
    { kind: "ring", x: 0, z: 0, atSec: at + 0.12, durationSec: 1.2, radius: 5.4, color: UMBRITE.hot, alpha: 0.65 },
    { kind: "flash", x: 0, z: 0, atSec: at + 0.05, durationSec: 1.6, radius: 1.6, color: UMBRITE.hot, alpha: 0.35 }
  ];
};

export type SiegeFireOptions = {
  readonly source?: SiegeFireSource | undefined;
  /** Height of the firing structure's ground above the target's, in tiles (3D terrain). */
  readonly sourceRise?: number;
  readonly view?: SiegeFireView;
};

/** The physics script for one siege structure firing on a battle tile. */
export const siegeFireFxScript = (tier: SiegeFireTier, options: SiegeFireOptions = {}): FxScript => (sim, rand, density) => {
  const view = options.view ?? "3d";
  const marks: FxGroundMark[] = [];
  const impact = impactSpecFor(tier);
  const shellSize = shellSizeFor(tier);
  const shots = shotsFor(tier, rand);
  const source = options.source;
  for (const [index, shot] of shots.entries()) {
    // Unknown source: the shell drops in steeply from off-screen and only the impact is staged.
    const from = source
      ? muzzleFor(tier, view, source, options.sourceRise ?? 0, shot.barrel ?? 0)
      : { x: shot.toX - 1.1, y: view === "3d" ? 4 : 2.6, z: shot.toZ - 0.7 };
    const launchAt = source ? shot.launchAt : shot.launchAt - shots[0]!.launchAt;
    const flight = source ? flightSecFor(tier, from, shot.toX, shot.toZ) : 0.42;
    const arc = solveShellArc(from, shot.toX, shot.toZ, launchAt, flight, source ? GRAVITY[tier] : 4);
    if (source) {
      if (tier === "DREAD_TOWER" && index === 0) emitDreadCharge(sim, rand, density, from, launchAt);
      marks.push(...emitMuzzleBlast(sim, rand, density, arc, { power: tier === "DREAD_TOWER" ? 1.35 : tier === "SIEGE_TOWER" ? 0.85 : 1, smokeRing: index === 0 }));
    }
    emitShell(sim, rand, density, arc, { size: shellSize, trail: source ? (tier === "DREAD_TOWER" ? 26 : 16) : 6 });
    const landAt = launchAt + flight;
    marks.push(...emitImpact(sim, rand, density, shot.toX, shot.toZ, landAt, impact));
    if (tier === "DREAD_TOWER") marks.push(...emitDreadAftermath(sim, rand, density, landAt));
  }
  return { marks };
};

/** Shortest signed step from `from` to `to` on a wrapping axis of length `dim`. */
export const wrappedDelta = (from: number, to: number, dim: number): number => {
  let delta = to - from;
  if (delta > dim / 2) delta -= dim;
  if (delta < -dim / 2) delta += dim;
  return delta;
};

export type SiegeFireCast = { readonly x: number; readonly y: number; readonly fromX?: number | undefined; readonly fromY?: number | undefined; readonly tier?: SiegeFireTier | undefined };

/** Firing structure offset from the battle tile for a queued cast, or undefined when the cast has no source. */
export const siegeFireSourceFor = (cast: SiegeFireCast, worldWidth: number, worldHeight: number): SiegeFireSource | undefined =>
  cast.fromX === undefined || cast.fromY === undefined
    ? undefined
    : { dx: wrappedDelta(cast.x, cast.fromX, worldWidth), dy: wrappedDelta(cast.y, cast.fromY, worldHeight) };
