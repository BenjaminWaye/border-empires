import { buildArtilleryFoundation, buildArtilleryFrame } from "./open-artillery-models.js";
import { armourBlock, driveAuger, servicePanel, valve } from "./installation-detail.js";
import { octagonPlate, type TownBuilders } from "../client-map-3d-town-overlay/town-parts.js";

// The same stone, machined iron and brass kit used by refineries and monuments.
// These are visual housings only; native siege overlays own targeting and beams.
const hatch = (t: TownBuilders, x: number, y: number, z: number): void => {
  t.body.box(x, y, z, 0.075, 0.11, 0.018, "brassDark");
  t.body.box(x, y + 0.009, z + 0.01, 0.057, 0.09, 0.008, "ironDark");
  t.body.box(x + 0.018, y + 0.044, z + 0.016, 0.006, 0.021, 0.006, "brass");
  t.glow.box(x, y + 0.08, z + 0.015, 0.031, 0.005, 0.004, "lampWarm");
};

export const buildUmbriteRig = (t: TownBuilders): void => {
  octagonPlate(t, 0.38, false);
  // Recessed drill well, enclosed drive bridge and a captive drill shaft.
  t.body.cylinder(-0.055, 0, 0.015, 0.115, 0.14, 0.035, "stoneLight", 12);
  t.body.cylinder(-0.055, 0.035, 0.015, 0.09, 0.105, 0.04, "ironDark", 12);
  t.body.ring(-0.055, 0.076, 0.015, 0.09, "brass", 0.10);
  t.body.cylinder(-0.055, 0.077, 0.015, 0.035, 0.045, 0.27, "plate", 12);
  driveAuger(t);
  for (const x of [-0.185, 0.075]) {
    armourBlock(t, x, 0.015, 0.015, 0.065, 0.35, 0.105, "iron");
    t.body.box(x, 0.04, 0.072, 0.04, 0.28, 0.009, "stoneLight");
    t.body.box(x, 0.06, 0.079, 0.008, 0.23, 0.006, "brass");
    t.body.pipe(x, 0.055, -0.15, x, 0.34, 0.015, 0.014, "brassDark");
  }
  armourBlock(t, -0.055, 0.365, 0.015, 0.34, 0.06, 0.14, "ironDark");
  armourBlock(t, -0.055, 0.425, 0.015, 0.35, 0.015, 0.15, "iron");
  for (const z of [-0.058, 0.088]) t.body.box(-0.055, 0.431, z, 0.32, 0.006, 0.006, "brass");
  for (const x of [-0.212, 0.102]) t.body.box(x, 0.431, 0.015, 0.006, 0.006, 0.14, "brassDark");
  armourBlock(t, -0.055, 0.44, 0.015, 0.15, 0.045, 0.12, "graphite");
  for (let i = 0; i < 5; i++) t.body.box(-0.11 + i * 0.027, 0.448, 0.078, 0.012, 0.026, 0.008, "brassDark");
  // Sealed receiver drums, shielded sight glasses and connected manifolds.
  for (const z of [-0.12, 0.14]) {
    t.body.cylinder(0.225, 0.012, z, 0.065, 0.075, 0.025, "stoneLight", 12);
    t.body.cylinder(0.225, 0.037, z, 0.052, 0.052, 0.19, "ironDark", 12);
    t.body.dome(0.225, 0.227, z, 0.052, "graphite", 12, 0.5);
    for (const y of [0.07, 0.19]) t.body.ring(0.225, y, z, 0.055, "brass", 0.10);
    t.body.box(0.225, 0.10, z + 0.052, 0.026, 0.07, 0.012, "brassDark");
    t.glow.box(0.225, 0.11, z + 0.06, 0.01, 0.05, 0.004, "lampWarm");
    valve(t, 0.225, 0.25, z);
    t.body.pipe(0.225, 0.23, z, 0.11, 0.23, z, 0.012, "brass");
    t.body.cylinder(0.11, 0.21, z, 0.019, 0.019, 0.035, "brassDark", 10);
    t.body.pipe(0.11, 0.23, z, 0.11, 0.12, z, 0.012, "iron");
    t.body.pipe(0.11, 0.12, z, 0.11, 0.12, 0.015, 0.012, "iron");
  }
  t.body.pipe(0.11, 0.12, 0.015, -0.055, 0.12, 0.015, 0.018, "brassDark");
  // Rear control cabinet leaves the foreground around the drill clear.
  armourBlock(t, -0.13, 0.015, -0.20, 0.19, 0.12, 0.10, "stoneDark");
  t.body.box(-0.13, 0.135, -0.20, 0.20, 0.014, 0.11, "brassDark");
  hatch(t, -0.13, 0.024, -0.142);
  // Captive drive covers, flush fasteners and vessel seam plates catch the light
  // without cluttering the open foreground or adding material draws.
  for (const x of [-0.185, 0.075]) for (const y of [0.06, 0.29]) {
    t.body.pipe(x - 0.019, y, 0.078, x - 0.019, y, 0.084, 0.0035, "brassDark", 6);
    t.body.pipe(x + 0.019, y, 0.078, x + 0.019, y, 0.084, 0.0035, "brassDark", 6);
  }
  for (const z of [-0.12, 0.14]) {
    for (const y of [0.09, 0.17]) t.body.box(0.272, y, z, 0.012, 0.016, 0.034, "iron");
    t.body.pipe(0.263, 0.07, z - 0.027, 0.263, 0.19, z - 0.027, 0.003, "brassDark", 5);
  }

};

export const buildSiegeHousing = (t: TownBuilders, dread: boolean): void => {
  if (!dread) { buildArtilleryFoundation(t); buildArtilleryFrame(t, "tower"); return; }
  octagonPlate(t, 0.38, false);
  // Octagonal casemate, recessed servicing bays and a stepped traversing crown.
  t.body.cylinder(0, 0, 0, 0.23, 0.28, 0.08, "stoneDark", 8, Math.PI / 8);
  t.body.cylinder(0, 0.08, 0, 0.17, 0.21, 0.34, "ironDark", 8, Math.PI / 8);
  for (const y of [0.08, 0.30, 0.42]) t.body.cylinder(0, y, 0, 0.21, 0.215, 0.016, "brassDark", 8, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, x = Math.sin(a), z = Math.cos(a);
    t.body.pipe(x * 0.25, 0.035, z * 0.25, x * 0.17, 0.41, z * 0.17, 0.018, "stoneLight");
    servicePanel(t, a, dread);
  }
  hatch(t, 0, 0.09, 0.194);
  armourBlock(t, 0, 0.005, 0.266, 0.12, 0.026, 0.055, "stoneDark");
  armourBlock(t, 0, 0.031, 0.239, 0.11, 0.026, 0.045, "stoneLight");
  for (const side of [-1, 1]) {
    armourBlock(t, side * 0.25, 0.015, -0.09, 0.065, 0.115, 0.14, "ironDark");
    for (let i = 0; i < 4; i++) t.body.box(side * 0.25, 0.13, -0.14 + i * 0.031, 0.047, 0.009, 0.01, "brassDark");
    t.body.pipe(side * 0.245, 0.07, -0.09, side * 0.16, 0.36, -0.09, 0.008, "iron");
  }
  for (const x of [-0.032, 0.032]) t.body.pipe(x, 0.035, -0.215, x, 0.41, -0.175, 0.004, "iron");
  for (let i = 0; i < 7; i++) {
    const y = 0.05 + i * 0.05, z = -0.215 + (y - 0.035) * 0.04 / 0.375;
    t.body.pipe(-0.035, y, z, 0.035, y, z, 0.003, "brassDark", 5);
  }
  t.body.cylinder(0, 0.436, 0, 0.16, 0.19, 0.045, "iron", 16);
  t.body.ring(0, 0.483, 0, 0.16, "brass", 0.055);
  // Shielded feed lines and flush maintenance fittings articulate the rear.
  for (const side of [-1, 1]) {
    t.body.pipe(side * 0.075, 0.12, -0.185, side * 0.075, 0.44, -0.14, 0.006, "brassDark", 6);
    armourBlock(t, side * 0.075, 0.20, -0.183, 0.038, 0.065, 0.015, "iron");
  }
  if (dread) {
    // Higher tier: four armoured capacitor pylons support the containment crown.
    for (const x of [-0.115, 0.115]) for (const z of [-0.115, 0.115]) {
      armourBlock(t, x, 0.48, z, 0.065, 0.17, 0.065, "iron");
      t.body.box(x + Math.sign(x) * 0.034, 0.51, z, 0.012, 0.12, 0.048, "stoneLight");
      for (const y of [0.52, 0.60, 0.64]) t.body.box(x, y, z, 0.074, 0.012, 0.074, "brassDark");
      t.body.box(x, 0.52, z + 0.03, 0.025, 0.10, 0.007, "brass");
      t.body.pipe(x, 0.65, z, x * 0.5, 0.69, z * 0.5, 0.016, "brassDark");
    }
    t.body.ring(0, 0.65, 0, 0.165, "brassDark", 0.075);
  }
};

export const buildBatteryHousing = (t: TownBuilders): void => {
  buildArtilleryFoundation(t);
  buildArtilleryFrame(t, "battery");
};
