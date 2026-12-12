import type { TownBuilders } from "../client-map-3d-town-overlay/town-parts.js";
import type { TownColor } from "../client-map-3d-town-overlay/town-mesh-builder.js";

export const armourBlock = (t: TownBuilders, x: number, y: number, z: number, w: number, h: number, d: number, color: TownColor, ry = 0): void => {
  t.body.chamferedBox(x, y + h / 2, z, w, h, d, color, ry);
};

/** Bolt-on plate and inset lamp follow the casemate taper, including the
 * octagonal apothem. The backing meets the shell throughout its height. */
export const servicePanel = (t: TownBuilders, angle: number, warm: boolean): void => {
  const shell = (y: number): number => (0.21 - (y - 0.08) * (0.04 / 0.34)) * Math.cos(Math.PI / 8);
  const y0 = 0.15, y1 = 0.34, r0 = shell(y0), r1 = shell(y1);
  const slant = Math.atan2(r1 - r0, y1 - y0), mid = (r0 + r1) / 2;
  const sin = Math.sin(angle), cos = Math.cos(angle), facing = angle + Math.PI / 2;
  t.body.chamferedBox(sin * (mid + 0.004), (y0 + y1) / 2, cos * (mid + 0.004), 0.018, Math.hypot(y1 - y0, r1 - r0), 0.072, "iron", facing, slant);
  // Narrow windows are framed and recessed, keeping the large armour faces quiet.
  for (const y of [0.20, 0.24, 0.28]) {
    const r = shell(y) + 0.014;
    t.glow.box(sin * r, y, cos * r, 0.028, 0.005, 0.004, warm ? "lampWarm" : "aether", angle);
  }
  for (const y of [0.17, 0.32]) for (const side of [-1, 1]) {
    const r = shell(y) + 0.016, tx = cos * side * 0.024, tz = -sin * side * 0.024;
    t.body.pipe(sin * (r - 0.003) + tx, y, cos * (r - 0.003) + tz, sin * r + tx, y, cos * r + tz, 0.004, "brassDark", 6);
  }
};

export const driveAuger = (t: TownBuilders): void => {
  // Continuous four-turn screw, with its top captured inside the drive collar.
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const a = i * Math.PI * 8 / steps, b = (i + 1) * Math.PI * 8 / steps;
    t.body.pipe(-0.055 + Math.sin(a) * 0.044, 0.09 + i * 0.235 / steps, 0.015 + Math.cos(a) * 0.044,
      -0.055 + Math.sin(b) * 0.044, 0.09 + (i + 1) * 0.235 / steps, 0.015 + Math.cos(b) * 0.044, 0.006, "iron", 5);
  }
  t.body.cylinder(-0.055, 0.33, 0.015, 0.055, 0.06, 0.045, "ironDark", 16);
  t.body.cylinder(-0.055, 0.345, 0.015, 0.06, 0.06, 0.012, "brassDark", 16);
};

export const valve = (t: TownBuilders, x: number, y: number, z: number): void => {
  t.body.cylinder(x, y, z, 0.008, 0.012, 0.028, "iron", 8);
  t.body.ring(x, y + 0.03, z, 0.022, "brassDark", 0.12);
  for (const a of [0, Math.PI / 2]) t.body.pipe(x - Math.cos(a) * 0.022, y + 0.03, z - Math.sin(a) * 0.022, x + Math.cos(a) * 0.022, y + 0.03, z + Math.sin(a) * 0.022, 0.003, "brass", 5);
};
