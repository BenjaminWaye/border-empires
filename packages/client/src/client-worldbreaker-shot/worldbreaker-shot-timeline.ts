import { SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS } from "@border-empires/game-domain";

// One timeline for a Worldbreaker Shot (Sovereign Siege Engine Strike), shared
// by everything that plays it so they stay in step:
//
//   0 .. CHARGE      the engine charges: energy pours into the barrel and the
//                    ground starts to rumble; a red lance locks onto the target.
//   CHARGE           the engine fires: muzzle blast and a beam into the sky.
//   CHARGE .. IMPACT the shell comes down on the target.
//   IMPACT           the crater is torn open and the whole world shakes.
//
// The charge plays at the engine (fx-sovereign-siege-engine-charge.ts), the
// lance, shell and blast at the target (fx-sovereign-siege-engine-strike.ts).
// Both start when the strike announcement arrives, for every player; the
// server applies the blast SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS later.

/** The server lands the blast this long after announcing the shot, so the effect hits when the map changes. */
export const WORLDBREAKER_IMPACT_SEC = SOVEREIGN_SIEGE_ENGINE_STRIKE_IMPACT_DELAY_MS / 1000;
export const WORLDBREAKER_FLIGHT_SEC = 0.5;
export const WORLDBREAKER_CHARGE_SEC = WORLDBREAKER_IMPACT_SEC - WORLDBREAKER_FLIGHT_SEC;

/** How long after impact the world keeps shaking. */
const AFTERSHOCK_MS = 2_200;
const CHARGE_MS = WORLDBREAKER_CHARGE_SEC * 1000;
const IMPACT_MS = WORLDBREAKER_IMPACT_SEC * 1000;
/** Peak rumble while charging, as a share of the impact jolt. */
const CHARGE_RUMBLE = 0.12;
/** The kick the firing gives the ground, as a share of the impact jolt. */
const FIRE_KICK = 0.35;

/** Milliseconds from the start of the shot until the shaking has died away. */
export const WORLDBREAKER_SHAKE_TOTAL_MS = IMPACT_MS + AFTERSHOCK_MS;

/**
 * Shake strength 0..1 at `ageMs` after the shot began: a rumble building
 * through the charge, a kick as the engine fires, then the impact jolt
 * dying away.
 */
export const worldbreakerShakeIntensity = (ageMs: number): number => {
  if (ageMs < 0 || ageMs >= WORLDBREAKER_SHAKE_TOTAL_MS) return 0;
  if (ageMs < CHARGE_MS) return CHARGE_RUMBLE * (ageMs / CHARGE_MS) ** 2;
  if (ageMs < IMPACT_MS) {
    const since = (ageMs - CHARGE_MS) / (IMPACT_MS - CHARGE_MS);
    return CHARGE_RUMBLE + (FIRE_KICK - CHARGE_RUMBLE) * (1 - since);
  }
  const decay = 1 - (ageMs - IMPACT_MS) / AFTERSHOCK_MS;
  return decay * decay;
};

/**
 * Shake offset at `ageMs`, in units of the renderer's peak amplitude: a mix
 * of incommensurate sines so it never settles into an obvious loop.
 */
export const worldbreakerShakeOffset = (ageMs: number): { readonly x: number; readonly y: number; readonly z: number } => {
  const strength = worldbreakerShakeIntensity(ageMs);
  if (strength <= 0) return { x: 0, y: 0, z: 0 };
  return {
    x: (Math.sin(ageMs * 0.091) * 0.7 + Math.sin(ageMs * 0.237) * 0.3) * strength,
    y: Math.sin(ageMs * 0.131) * 0.35 * strength,
    z: (Math.cos(ageMs * 0.073) * 0.7 + Math.cos(ageMs * 0.191) * 0.3) * strength
  };
};
