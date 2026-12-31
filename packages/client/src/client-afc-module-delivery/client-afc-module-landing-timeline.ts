// One timeline for "a Module lands on your AFC", shared by the 3D sequence, the 2D glyph and the "docked" marker so
// they agree on when it touches down. Every age is milliseconds since the delivery was detected.

/** Before anything falls: the Manifest closes and the camera glides in (client-hud-v2-tech-requests.ts). */
export const AFC_MODULE_LEAD_MS = 750;
export const AFC_MODULE_DESCENT_MS = 1900;
/** Age at which the module touches its socket and becomes part of the AFC. */
export const AFC_MODULE_TOUCHDOWN_MS = AFC_MODULE_LEAD_MS + AFC_MODULE_DESCENT_MS;

/** The burn ends in a near-hover at this share of the descent, then the engines cut and it drops into the socket. */
const HOVER_AT = 0.8;
const HOVER_HEIGHT = 0.1;

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const descentT = (ageMs: number): number => clamp01((ageMs - AFC_MODULE_LEAD_MS) / AFC_MODULE_DESCENT_MS);

/** Height left to fall: 1 at the top of the drop, 0 once seated. */
export const afcModuleHeight = (ageMs: number): number => {
  const t = descentT(ageMs);
  if (t < HOVER_AT) return HOVER_HEIGHT + (1 - HOVER_HEIGHT) * (1 - t / HOVER_AT) ** 2;
  return HOVER_HEIGHT * (1 - ((t - HOVER_AT) / (1 - HOVER_AT)) ** 2);
};

/** Re-entry streak: full at the top, gone by the hover. */
export const afcModuleStreakAlpha = (ageMs: number): number => 1 - clamp01(descentT(ageMs) / HOVER_AT);

/** Braking thrusters: build through the fall and cut out for the final drop. */
export const afcModuleBrakeIntensity = (ageMs: number): number => {
  const t = descentT(ageMs);
  return t < HOVER_AT ? clamp01((t / HOVER_AT - 0.2) / 0.4) : 1 - clamp01((t - HOVER_AT) / 0.06);
};

export const isAfcModuleFalling = (ageMs: number): boolean => ageMs >= AFC_MODULE_LEAD_MS && ageMs < AFC_MODULE_TOUCHDOWN_MS;
