import type { SiegeBatteryVariant } from "@border-empires/shared";
import type { FxParticleSim } from "../fx-particle-sim.js";
import type { FxDensity, FxGroundMark, FxRandom, FxScript } from "../fx-script.js";
import { emitSiegeBeamStrike } from "./fx-siege-beam.js";
import { emitImpact, emitMuzzleBlast, emitShell, solveShellArc, type ImpactSpec, type Vec3 } from "./fx-siege-fire-parts.js";

// What a siege structure firing on a battle looks like (queued by
// triggerSiegeBombardmentForNewBattle in client-siege-bombardment.ts and
// played by both map renderers). Scripts are centred on the TARGET tile; the
// firing structure sits at `source` tiles away. Each tier escalates:
//
//   Siege Battery: a cannon: one heavy shell lobbed from the muzzle.
//   Siege Tower:   the aether lens flares, then a cyan-violet beam burns the
//                  target for ~0.8 s (sparks, molten glow, scorched smoke)
//                  and pops when it cuts out (fx-siege-beam.ts).
//   Dread Tower:   a long charge spirals Umbrite into the lens, then a thick
//                  double-core magenta beam sweeps the target for ~1.25 s:
//                  the ground erupts on contact, burns, and the cut-out
//                  throws a field of rock and shards with a double shockwave
//                  and lingering purple smoke.
//
// With no known source (the structure is gone or out of view) the shell drops
// in, or the beam comes down steeply from off-screen, and the tier's impact plays.

export type SiegeFireTier = SiegeBatteryVariant;

/** Firing structure relative to the target, in tiles (already wrapped to the shortest way round). */
export type SiegeFireSource = { readonly dx: number; readonly dy: number };

export type SiegeFireView = "3d" | "2d";

/**
 * Muzzle position in tiles: height above the ground and distance forward of
 * the structure's tile centre toward the target. 3D values follow the open
 * artillery models (PR #3291, develop e670fd8: client-siege-models/open-artillery-models.ts
 * and open-artillery-overlay.ts; one model unit = one tile):
 *   Siege Battery: pivot 0.26 + base lift 0.016, bore centre ~-0.008 -> 0.27;
 *                  square muzzle frame at local z 0.34 -> 0.35 forward.
 *   Siege Tower:   pivot 1.085 + 0.016, channel at local y -0.006 x1.25 -> 1.09;
 *                  forked muzzle at local z ~0.33 x1.05 -> 0.35 forward.
 *   Dread Tower:   reactor core centre, emitterY 1.0 in client-map-3d-siege-tower-pieces.ts, no forward offset.
 * The 2D map draws height as a lift up the screen, so its muzzles sit just
 * above the sprites instead.
 */
const MUZZLE_HEIGHT: Readonly<Record<SiegeFireView, Readonly<Record<SiegeFireTier, number>>>> = {
  "3d": { SIEGE_BATTERY: 0.27, SIEGE_TOWER: 1.09, DREAD_TOWER: 1 },
  "2d": { SIEGE_BATTERY: 0.25, SIEGE_TOWER: 0.45, DREAD_TOWER: 0.5 }
};
const MUZZLE_FORWARD: Readonly<Record<SiegeFireTier, number>> = { SIEGE_BATTERY: 0.35, SIEGE_TOWER: 0.35, DREAD_TOWER: 0 };
/** Beat between the aim override turning the model and the first shot. */
export const FIRE_DELAY_SEC = 0.18;

const BATTERY_IMPACT: ImpactSpec = { power: 1, rocks: 14, bounce: [0.25, 0.45], shards: 4, smoke: 8, smokeLifeSec: 2.8 };

const muzzleFor = (tier: SiegeFireTier, view: SiegeFireView, source: SiegeFireSource, rise: number): Vec3 => {
  const len = Math.hypot(source.dx, source.dy);
  // A structure standing on the battle tile itself fires "south", matching the model's default pose.
  const fx = len > 1e-6 ? -source.dx / len : 0;
  const fz = len > 1e-6 ? -source.dy / len : 1;
  const forward = MUZZLE_FORWARD[tier];
  return { x: source.dx + fx * forward, y: MUZZLE_HEIGHT[view][tier] + rise, z: source.dy + fz * forward };
};

const BATTERY_GRAVITY = 10;

export type SiegeFireOptions = {
  readonly source?: SiegeFireSource | undefined;
  /** Height of the firing structure's ground above the target's, in tiles (3D terrain). */
  readonly sourceRise?: number;
  readonly view?: SiegeFireView;
};

/** Siege Battery: one shell from the cannon mouth, or dropping in from off-screen when the battery is unknown. */
const emitBatteryShot = (sim: FxParticleSim, rand: FxRandom, density: FxDensity, view: SiegeFireView, options: SiegeFireOptions): FxGroundMark[] => {
  const source = options.source;
  const from = source ? muzzleFor("SIEGE_BATTERY", view, source, options.sourceRise ?? 0) : { x: -1.1, y: view === "3d" ? 4 : 2.6, z: -0.7 };
  const launchAt = source ? FIRE_DELAY_SEC : 0;
  const flight = source ? 0.7 + Math.hypot(from.x, from.z) * 0.08 : 0.42;
  const arc = solveShellArc(from, 0, 0, launchAt, flight, source ? BATTERY_GRAVITY : 4);
  const marks: FxGroundMark[] = [];
  if (source) marks.push(...emitMuzzleBlast(sim, rand, density, arc, { power: 1, smokeRing: true }));
  emitShell(sim, rand, density, arc, { size: 0.13, trail: source ? 16 : 6 });
  marks.push(...emitImpact(sim, rand, density, 0, 0, launchAt + flight, BATTERY_IMPACT));
  return marks;
};

/** The physics script for one siege structure firing on a battle tile. */
export const siegeFireFxScript = (tier: SiegeFireTier, options: SiegeFireOptions = {}): FxScript => (sim, rand, density) => {
  const view = options.view ?? "3d";
  if (tier === "SIEGE_BATTERY") return { marks: emitBatteryShot(sim, rand, density, view, options) };
  // Towers fire a beam from the fork / reactor core; unknown source: it comes down steeply from above, off-screen.
  const lens = options.source ? muzzleFor(tier, view, options.source, options.sourceRise ?? 0) : undefined;
  return { marks: emitSiegeBeamStrike(sim, rand, density, tier, { emitter: lens, startAt: FIRE_DELAY_SEC, view }) };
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
