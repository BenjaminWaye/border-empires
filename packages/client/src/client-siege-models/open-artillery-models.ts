import { octagonPlate, type TownBuilders } from "../client-map-3d-town-overlay/town-parts.js";
import { armourBlock } from "./installation-detail.js";

export type ArtilleryKind = "battery" | "tower";
export const ARTILLERY_PIVOT_Y = { battery: 0.26, tower: 1.085 } as const;
export const ARTILLERY_PARK_PITCH = { battery: -0.07, tower: -0.035 } as const;

export const buildArtilleryFoundation = (t: TownBuilders): void => {
  octagonPlate(t, 0.38, false);
  for (const x of [-0.24, 0.24]) for (const z of [-0.23, 0.23]) {
    t.body.cylinder(x, 0.005, z, 0.012, 0.016, 0.04, "iron", 8);
    t.body.cylinder(x, 0.045, z, 0.018, 0.018, 0.008, "brassDark", 8);
  }
};

// A's two strong piers and the opening between them own the silhouette.
// This fixed architecture is separate from the traversing saddle and weapon.
export const buildArtilleryFrame = (t: TownBuilders, kind: ArtilleryKind): void => {
  const tower = kind === "tower", height = tower ? 0.58 : 0.18;
  for (const side of [-1, 1]) {
    const x = side * 0.205;
    armourBlock(t, x, 0.008, -0.02, tower ? 0.24 : 0.20, 0.045, 0.29, "stoneLight");
    t.body.taperedBox(x, 0.053, -0.02, tower ? 0.23 : 0.17, height, 0.25, "graphite");
    // Pale corner reinforcement follows the taper rather than standing loose.
    for (const edge of [-1, 1]) {
      t.body.pipe(x + edge * (tower ? 0.105 : 0.076), 0.055, 0.101, x + edge * (tower ? 0.073 : 0.052), height + 0.052, 0.067, 0.012, "stoneLight", 5);
    }
    armourBlock(t, x, height + 0.053, -0.02, tower ? 0.19 : 0.15, 0.028, 0.20, "brassDark");
    armourBlock(t, x, height + 0.081, -0.02, tower ? 0.185 : 0.145, 0.016, 0.19, "iron");
    // Narrow inset window and a lower service hatch give the piers human scale.
    const windowH = tower ? 0.20 : 0.065, windowY = tower ? 0.34 : 0.10;
    const front = (y: number): number => 0.105 - (y - 0.053) * 0.0375 / height;
    const centreY = windowY + windowH / 2, slant = Math.atan(-0.0375 / height);
    t.body.chamferedBox(x, centreY, front(centreY) + 0.003, 0.012, windowH, 0.029, "brassDark", Math.PI / 2, slant);
    t.glow.chamferedBox(x, centreY, front(centreY) + 0.010, 0.003, windowH * 0.72, 0.008, "lampWarm", Math.PI / 2, slant);
    if (tower) {
      armourBlock(t, x, 0.47, -0.02, 0.21, 0.025, 0.215, "stoneLight");
      t.body.box(x, 0.495, -0.02, 0.211, 0.006, 0.216, "brassDark");
    }
    armourBlock(t, x, 0.06, -0.143, 0.065, 0.075, 0.012, "iron");
  }
  if (tower) {
    // The bridge is directly supported by both pier capitals. No central column.
    armourBlock(t, 0, 0.655, -0.02, 0.62, 0.075, 0.23, "iron");
    t.body.box(0, 0.672, 0.099, 0.57, 0.009, 0.008, "brass");
    // Rear catwalk joins both capitals; open frontage keeps the accelerator clear.
    for (const x of [-0.25, 0.25]) {
      t.body.pipe(x, 0.728, -0.12, x, 0.793, -0.12, 0.0035, "iron", 6);
      t.body.pipe(x, 0.728, -0.03, x, 0.793, -0.03, 0.0035, "iron", 6);
      t.body.pipe(x, 0.793, -0.12, x, 0.793, -0.03, 0.003, "brassDark", 6);
    }
    t.body.pipe(-0.25, 0.793, -0.12, 0.25, 0.793, -0.12, 0.003, "brassDark", 6);
    // Rear service ladder stays on the back of a pier, leaving the central void clear.
    for (const x of [0.18, 0.23]) t.body.pipe(x, 0.04, -0.16, x, 0.66, -0.12, 0.0035, "iron");
    for (let i = 0; i < 12; i++) {
      const y = 0.07 + i * 0.05, z = -0.16 + (y - 0.04) * 0.04 / 0.62;
      t.body.pipe(0.176, y, z, 0.234, y, z, 0.003, "brassDark", 5);
    }
  } else {
    // Low recoil beds support the trunnion saddle without filling the foreground.
    for (const x of [-0.105, 0.105]) armourBlock(t, x, 0.025, -0.065, 0.065, 0.09, 0.26, "iron");
  }
  // Enclosed rear power/service annex, common to both tiers.
  armourBlock(t, 0.10, 0.01, -0.245, 0.21, tower ? 0.27 : 0.24, 0.12, "graphite");
  armourBlock(t, 0.10, tower ? 0.28 : 0.25, -0.245, 0.22, 0.018, 0.13, "iron");
  t.body.box(0.10, tower ? 0.292 : 0.262, -0.178, 0.21, 0.005, 0.005, "brassDark");
  // Enclosed annex door, roof seams and captive service fasteners.
  t.body.box(0.10, 0.055, -0.308, 0.065, 0.10, 0.012, "brassDark");
  t.body.box(0.10, 0.064, -0.316, 0.048, 0.082, 0.006, "ironDark");
  for (const x of [0.035, 0.165]) t.body.pipe(x, tower ? 0.301 : 0.271, -0.29, x, tower ? 0.301 : 0.271, -0.20, 0.0025, "brassDark", 5);
  for (let i = 0; i < 4; i++) {
    t.body.box(0.03 + i * 0.043, 0.055, -0.182, 0.017, 0.08, 0.009, "ironDark");
    t.glow.box(0.03 + i * 0.043, 0.075, -0.175, 0.006, 0.04, 0.004, "lampWarm");
  }
  for (const side of [-1, 1]) t.body.pipe(side * 0.16, 0.055, -0.12, side * 0.16, tower ? 0.64 : 0.18, -0.10, 0.009, "brassDark");
};

/** Saddle is yawed, but not pitched: its axle always supports the weapon. */
export const buildArtillerySaddle = (t: TownBuilders, kind: ArtilleryKind): void => {
  const base = kind === "tower" ? -0.375 : -0.18;
  t.body.cylinder(0, base, 0, 0.115, 0.13, 0.04, "ironDark", 16);
  t.body.ring(0, base + 0.04, 0, 0.11, "brassDark", 0.04);
  for (const side of [-1, 1]) {
    t.body.taperedBox(side * 0.10, base + 0.03, 0, 0.065, -base - 0.03, 0.14, "iron");
    t.body.pipe(side * 0.08, 0, 0, side * 0.13, 0, 0, 0.038, "brassDark", 16);
    t.body.pipe(side * 0.131, 0, 0, side * 0.136, 0, 0, 0.029, "iron", 16);
  }
};

/** The tower is a split-rail beam accelerator, not an enlarged battery gun.
 * Its captive blue channel, forked muzzle and enclosed rear chamber define
 * a distinct silhouette while the trunnion axis retains native targeting. */
const buildTowerAccelerator = (t: TownBuilders): void => {
  armourBlock(t, 0, -0.075, -0.09, 0.20, 0.16, 0.25, "iron");
  armourBlock(t, 0, 0.085, -0.10, 0.19, 0.026, 0.18, "graphite");
  // Recessed emission chamber feeds a genuinely open channel between two rails.
  t.glow.box(0, -0.038, 0.037, 0.06, 0.076, 0.004, "aether");
  for (const side of [-1, 1]) {
    armourBlock(t, side * 0.057, -0.032, 0.18, 0.038, 0.068, 0.30, "iron");
    armourBlock(t, side * 0.061, -0.055, 0.31, 0.047, 0.115, 0.045, "graphite");
    t.glow.box(side * 0.036, -0.006, 0.18, 0.004, 0.016, 0.29, "aether");
    t.body.box(side * 0.088, -0.045, 0.31, 0.008, 0.09, 0.043, "plate");
    // Captive side power buses return into the armoured breech.
    t.body.pipe(side * 0.11, 0.025, -0.19, side * 0.11, 0.025, -0.01, 0.012, "brassDark", 8);
    t.body.pipe(side * 0.11, 0.025, -0.01, side * 0.076, 0.025, 0.06, 0.01, "brassDark", 8);
    armourBlock(t, side * 0.102, -0.052, -0.08, 0.015, 0.10, 0.13, "graphite");
    for (let i = 0; i < 3; i++) t.body.box(side * 0.112, -0.035 + i * 0.03, -0.08, 0.007, 0.008, 0.10, "brassDark");
  }
  // Accelerator frames bind both rails; the open fork stays visible at the muzzle.
  for (const z of [0.07, 0.19, 0.29]) for (const side of [-1, 1]) {
    t.body.box(side * 0.078, -0.065, z, 0.016, 0.135, 0.018, "brassDark");
    t.body.box(0, side > 0 ? 0.057 : -0.065, z, 0.17, 0.013, 0.018, "brassDark");
  }
  t.body.pipe(0, 0, -0.245, 0, 0, -0.17, 0.065, "ironDark", 16);
  for (const z of [-0.24, -0.18]) {
    t.body.box(0, 0.06, z, 0.11, 0.012, 0.014, "brassDark");
    for (const side of [-1, 1]) t.body.box(side * 0.065, -0.06, z, 0.012, 0.12, 0.014, "brassDark");
  }
  for (let i = 0; i < 5; i++) t.body.box(-0.06 + i * 0.03, 0.112, -0.10, 0.012, 0.006, 0.11, "brassDark");
};

/** The battery's recoil cylinders stay with the cradle while the gun, and the
 * piston rods it carries, slide back through them when it fires. */
const buildBatteryRecoilCylinders = (t: TownBuilders): void => {
  for (const side of [-1, 1]) t.body.pipe(side * 0.075, -0.025, -0.12, side * 0.075, -0.025, 0.025, 0.017, "ironDark", 10);
};

/** Horizontal gun authored around its trunnion axis, firing along local +z.
 * `part` splits the battery's recoiling gun from its fixed recoil cylinders
 * for the animated overlay; "all" is the complete, assembled weapon. */
export const buildArtilleryWeapon = (t: TownBuilders, kind: ArtilleryKind, part: "all" | "gun" | "cylinders" = "all"): void => {
  if (kind === "tower") { if (part !== "cylinders") buildTowerAccelerator(t); return; }
  if (part !== "gun") buildBatteryRecoilCylinders(t);
  if (part === "cylinders") return;
  armourBlock(t, 0, -0.052, -0.045, 0.15, 0.105, 0.26, "iron");
  armourBlock(t, 0, -0.044, -0.16, 0.13, 0.088, 0.045, "graphite");
  // Four joined staves form a square, open bore, not a capped box or crystal ball.
  for (const side of [-1, 1]) {
    armourBlock(t, side * 0.034, -0.037, 0.20, 0.017, 0.074, 0.28, "iron");
    armourBlock(t, 0, side > 0 ? 0.025 : -0.042, 0.20, 0.055, 0.017, 0.28, "iron");
    // Recoil piston rods run from the breech into the cradle's cylinders.
    t.body.pipe(side * 0.075, -0.025, -0.12, side * 0.075, -0.025, 0.15, 0.01, "plate", 10);
  }
  // Square muzzle frame and two captive stress collars with recessed dark bore.
  for (const z of [0.065, 0.19, 0.34]) for (const side of [-1, 1]) {
    t.body.box(side * 0.047, -0.05, z, 0.013, 0.10, 0.018, z === 0.34 ? "brass" : "brassDark");
    t.body.box(0, side > 0 ? 0.039 : -0.05, z, 0.09, 0.011, 0.018, z === 0.34 ? "brass" : "brassDark");
  }
  // Quiet upper armour planes, a vent bank and captive fasteners at the breech.
  armourBlock(t, 0, 0.053, -0.065, 0.14, 0.02, 0.14, "graphite");
  for (let i = 0; i < 4; i++) t.body.box(-0.045 + i * 0.03, 0.074, -0.075, 0.012, 0.006, 0.07, "brassDark");
  for (const side of [-1, 1]) for (const z of [-0.13, 0.035]) t.body.pipe(side * 0.076, 0.027, z, side * 0.082, 0.027, z, 0.0045, "brassDark", 6);
};

export const buildArtillerySensor = (t: TownBuilders): void => {
  t.body.cylinder(0, 0, 0, 0.015, 0.02, 0.025, "iron", 10);
  armourBlock(t, 0, 0.025, 0, 0.035, 0.018, 0.026, "brassDark");
  t.glow.box(0, 0.029, 0.015, 0.019, 0.009, 0.004, "aether");
};
