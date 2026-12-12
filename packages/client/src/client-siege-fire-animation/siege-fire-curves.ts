import { SIEGE_AIM_DURATION_MS } from "../client-battle-overlay/client-siege-bombardment.js";
import { FIRE_DELAY_SEC } from "../client-fx-physics/siege-fire-recipes/fx-siege-fire.js";
import { siegeBeamTiming } from "../client-fx-physics/siege-fire-recipes/fx-siege-beam.js";

// Client-visual only: how the siege MODELS react when their structure fires
// (the particle shot itself is the bombardment fx). All curves are pure
// functions of the seconds since the structure was told to fire, so the 3D
// overlays and the 2D sprite draw agree and tests can sample them.
//
// No new state: the firing moment is read back from state.siegeAimOverrides,
// which triggerSiegeBombardmentForNewBattle (client-siege-bombardment.ts)
// already writes once per firing structure with expiresAt = firedAt +
// SIEGE_AIM_DURATION_MS, and prunes when the next battle registers. Every
// animation below ends inside that aim window, so an expired override means
// "no animation" and nothing has to be remembered per tile.

export type SiegeFireTier = "SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER";

/** Reads the firing moment of a structure from the aim overrides. */
export type SiegeFireSource = {
  readonly state: { readonly siegeAimOverrides: ReadonlyMap<string, { readonly expiresAt: number }> };
  readonly keyFor: (x: number, y: number) => string;
};

/** Beat between the aim override turning the model and the shot, and each tower's
 * charge and beam length: read from the bombardment fx so model and shot stay in step. */
export const SIEGE_FIRE_DELAY_SEC = FIRE_DELAY_SEC;
const towerTiming = (tier: "SIEGE_TOWER" | "DREAD_TOWER") => {
  const { chargeSec, durationSec } = siegeBeamTiming(tier);
  const fireAtSec = SIEGE_FIRE_DELAY_SEC + chargeSec;
  // The model keeps its flare/settle going for the whole beam, plus a short settle.
  return { chargeSec, fireAtSec, endSec: fireAtSec + Math.max(0.9, durationSec + 0.3) };
};
export const SIEGE_FIRE_TIMING: Readonly<Record<SiegeFireTier, { readonly chargeSec: number; readonly fireAtSec: number; readonly endSec: number }>> = {
  SIEGE_BATTERY: { chargeSec: 0, fireAtSec: SIEGE_FIRE_DELAY_SEC, endSec: SIEGE_FIRE_DELAY_SEC + 0.6 },
  SIEGE_TOWER: towerTiming("SIEGE_TOWER"),
  DREAD_TOWER: towerTiming("DREAD_TOWER")
};

/** Seconds since the structure on (wx, wy) fired, or undefined when it has no live aim override. */
export const siegeFireElapsedSec = (source: SiegeFireSource | undefined, wx: number, wy: number, nowMs: number): number | undefined => {
  if (!source || source.state.siegeAimOverrides.size === 0) return undefined;
  const override = source.state.siegeAimOverrides.get(source.keyFor(wx, wy));
  if (!override || override.expiresAt <= nowMs) return undefined;
  return (nowMs - (override.expiresAt - SIEGE_AIM_DURATION_MS)) / 1000;
};

const KICK_SEC = 0.05;
const RETURN_SEC = 0.5;

/**
 * Recoil travel as a fraction of full kick, `u` seconds after the shot:
 * 0 before it, snaps back to 1 within KICK_SEC, then springs home over
 * RETURN_SEC with one damped overshoot past rest (negative), ending at exactly 0.
 */
export const recoilKick = (u: number): number => {
  if (u <= 0) return 0;
  if (u < KICK_SEC) return 1 - (1 - u / KICK_SEC) ** 3;
  const r = (u - KICK_SEC) / RETURN_SEC;
  if (r >= 1) return 0;
  return Math.exp(-4 * r) * Math.cos(1.5 * Math.PI * r);
};

/** 0 before `u` = 0, a fast attack, then a cubic fall to exactly 0 at `fallSec`. */
const flash = (u: number, attackSec: number, fallSec: number): number => {
  if (u <= 0 || u >= fallSec) return 0;
  if (u < attackSec) return u / attackSec;
  return (1 - (u - attackSec) / (fallSec - attackSec)) ** 3;
};

export type SiegeBatteryFirePose = {
  /** Tiles the gun slides back along its bore (negative = overshoot forward). */
  readonly slide: number;
  /** Radians the muzzle jumps up on its trunnion. */
  readonly pitchKick: number;
};

export const BATTERY_SLIDE_TILES = 0.15;
export const BATTERY_PITCH_KICK_RAD = 0.12;

/** The battery's gun kicking back in its cradle; undefined outside the shot. */
export const siegeBatteryFirePose = (elapsedSec: number): SiegeBatteryFirePose | undefined => {
  const { fireAtSec, endSec } = SIEGE_FIRE_TIMING.SIEGE_BATTERY;
  if (elapsedSec < 0 || elapsedSec >= endSec) return undefined;
  const kick = recoilKick(elapsedSec - fireAtSec);
  return { slide: kick * BATTERY_SLIDE_TILES, pitchKick: Math.max(0, kick) * BATTERY_PITCH_KICK_RAD };
};

export type SiegeTowerFirePose = {
  /** 0..1 build-up before the discharge (accelerating). */
  readonly charge: number;
  /** 0..1 discharge flare, peaking just after the shot. */
  readonly flare: number;
  /** Recoil fraction (see recoilKick). */
  readonly kick: number;
  /** Extra precession angle for the Dread rings (rad): spins up through the
   * charge, back down after; whole turns at the end so the rings rejoin their idle path. */
  readonly ringSpin: number;
  /** Energy packets' travel phase along the accelerator channel (rad). */
  readonly packetPhase: number;
};

const DREAD_EXTRA_TURNS = 2;
const SPIN_DOWN_TAU = 0.3;

/** Unnormalised integral of the ring speed boost: a linear ramp over the
 * charge, then an exponential spin-down after the discharge. */
const spinIntegral = (t: number, start: number, chargeSec: number): number => {
  const s = t - start;
  if (s <= 0) return 0;
  if (s <= chargeSec) return (s * s) / (2 * chargeSec);
  const d = s - chargeSec;
  return chargeSec / 2 + SPIN_DOWN_TAU * (1 - Math.exp(-d / SPIN_DOWN_TAU));
};

/** The Siege/Dread Tower charging and discharging; undefined outside the shot. */
export const siegeTowerFirePose = (tier: "SIEGE_TOWER" | "DREAD_TOWER", elapsedSec: number): SiegeTowerFirePose | undefined => {
  const { chargeSec, fireAtSec, endSec } = SIEGE_FIRE_TIMING[tier];
  if (elapsedSec < 0 || elapsedSec >= endSec) return undefined;
  const start = fireAtSec - chargeSec;
  const s = Math.min(1, Math.max(0, (elapsedSec - start) / chargeSec));
  const u = elapsedSec - fireAtSec;
  // The charge glow holds through the flare, then drains with it.
  const charge = u < 0 ? s * s : u >= 0.45 ? 0 : (1 - u / 0.45) ** 3;
  const total = spinIntegral(endSec, start, chargeSec);
  return {
    charge,
    flare: flash(u, 0.04, 0.5),
    kick: recoilKick(u),
    ringSpin: (2 * Math.PI * DREAD_EXTRA_TURNS * spinIntegral(elapsedSec, start, chargeSec)) / total,
    packetPhase: elapsedSec * 30 + s * 40
  };
};
