import { BoxGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, RepeatWrapping, SRGBColorSpace, Shape, SphereGeometry, type BufferGeometry, type Texture } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The dock-assault troop carrier's model, built from primitives and merged
// into one geometry per material, so each carrier costs about a dozen draw
// calls. An armoured landing craft: two chamfered sponsons frame an open troop
// bay with a non-slip deck, a command tower aft carries a glowing visor, a
// twin autocannon and a radar mast, twin thrusters sit at the stern, and a
// hazard-striped bow ramp drops onto the beach. The attacker's colour runs
// as light strips along the sponsons and the running lights.
//
// Forward is local +Z. The bay between the sponsons (|x| < 0.15) and the
// deck top at y = 0.055 are fixed: landingMarinePose walks marines out of
// the bay at those heights, and the ramp hinge sits at (0, 0.055, 0.30).

export type CarrierPartKey = "armor" | "metal" | "trim" | "deck" | "glass" | "glow" | "accent";
export type CarrierRampKey = "armor" | "metal" | "hazard";

export const CARRIER_HINGE = { y: 0.055, z: 0.3 } as const;
export const CARRIER_RADAR = { x: 0.07, y: 0.33, z: -0.27 } as const;
export const CARRIER_STERN_Z = -0.37;

type Bins<K extends string> = Record<K, BufferGeometry[]>;

const merge = <K extends string>(bins: Bins<K>): Record<K, BufferGeometry> => {
  const out = {} as Record<K, BufferGeometry>;
  for (const key of Object.keys(bins) as K[]) {
    const merged = mergeGeometries(bins[key].map((part) => part.index ? part.toNonIndexed() : part), false);
    for (const part of bins[key]) part.dispose();
    if (!merged) throw new Error(`dock carrier: could not merge ${key}`);
    out[key] = merged;
  }
  return out;
};

const placed = (geometry: BufferGeometry, x: number, y: number, z: number, rotX = 0, rotY = 0, rotZ = 0): BufferGeometry => {
  if (rotX) geometry.rotateX(rotX);
  if (rotY) geometry.rotateY(rotY);
  if (rotZ) geometry.rotateZ(rotZ);
  return geometry.translate(x, y, z);
};

// Side profile of a sponson (z along, y up): flat bottom, raked bow, sloped stern.
const sponsonShape = (): Shape => {
  const shape = new Shape();
  shape.moveTo(-0.33, 0.02);
  shape.lineTo(-0.36, 0.1);
  shape.lineTo(-0.34, 0.165);
  shape.lineTo(0.27, 0.165);
  shape.lineTo(0.335, 0.11);
  shape.lineTo(0.3, 0.0);
  shape.lineTo(0.22, -0.025);
  shape.lineTo(-0.3, -0.025);
  shape.closePath();
  return shape;
};

/** A chamfered armour slab: the side profile extruded across the beam. */
const sponson = (side: number, width: number): BufferGeometry => {
  const geometry = new ExtrudeGeometry(sponsonShape(), { depth: width - 0.016, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 1 });
  // Shape x -> world z, extrusion -> world -x.
  geometry.rotateY(-Math.PI / 2);
  const centreX = side * 0.21;
  return geometry.translate(centreX + (width - 0.016) / 2, 0, 0);
};

export const buildCarrierHull = (): Record<CarrierPartKey, BufferGeometry> => {
  const bins: Bins<CarrierPartKey> = { armor: [], metal: [], trim: [], deck: [], glass: [], glow: [], accent: [] };
  const box = (key: CarrierPartKey, w: number, h: number, d: number, x: number, y: number, z: number, rotX = 0, rotY = 0, rotZ = 0): void => {
    bins[key].push(placed(new BoxGeometry(w, h, d), x, y, z, rotX, rotY, rotZ));
  };
  const cyl = (key: CarrierPartKey, r0: number, r1: number, h: number, x: number, y: number, z: number, rotX = 0, rotZ = 0, seg = 12): void => {
    bins[key].push(placed(new CylinderGeometry(r0, r1, h, seg), x, y, z, rotX, 0, rotZ));
  };

  // Bay floor and keel between the sponsons.
  box("deck", 0.31, 0.012, 0.56, 0, 0.049, -0.01);
  box("metal", 0.32, 0.05, 0.6, 0, 0.018, -0.02);
  for (const side of [-1, 1]) {
    bins.armor.push(sponson(side, 0.11));
    // Raised top plate, outer skirt and bow cheek: layered armour reads as armour.
    box("trim", 0.086, 0.014, 0.5, side * 0.21, 0.172, -0.04);
    box("armor", 0.014, 0.06, 0.48, side * 0.27, 0.075, -0.03, 0, 0, side * 0.12);
    box("armor", 0.1, 0.07, 0.06, side * 0.21, 0.135, 0.27, -0.5);
    // Bay wall ribs facing the troops.
    for (let i = 0; i < 6; i += 1) box("metal", 0.008, 0.11, 0.012, side * 0.152, 0.11, -0.16 + i * 0.075);
    box("glow", 0.003, 0.006, 0.4, side * 0.149, 0.15, 0.02);
    // Vents and an access hatch on the sponson tops.
    for (let i = 0; i < 4; i += 1) box("metal", 0.05, 0.006, 0.008, side * 0.21, 0.181, 0.06 + i * 0.016);
    cyl("metal", 0.018, 0.018, 0.006, side * 0.21, 0.181, -0.1, 0, 0, 14);
    cyl("trim", 0.012, 0.012, 0.008, side * 0.21, 0.183, -0.1, 0, 0, 14);
    // Attacker-colour light strips and bow running lights.
    box("accent", 0.008, 0.008, 0.34, side * 0.265, 0.168, -0.02);
    box("accent", 0.06, 0.006, 0.01, side * 0.21, 0.181, 0.2);
    bins.accent.push(placed(new SphereGeometry(0.009, 10, 8), side * 0.25, 0.17, 0.29));
    // Twin thrusters at the stern: housing, nozzle ring, hot core.
    cyl("armor", 0.04, 0.045, 0.08, side * 0.19, 0.06, -0.345, Math.PI / 2);
    cyl("metal", 0.034, 0.038, 0.012, side * 0.19, 0.06, CARRIER_STERN_Z - 0.01, Math.PI / 2, 0, 16);
    cyl("glow", 0.026, 0.026, 0.004, side * 0.19, 0.06, CARRIER_STERN_Z - 0.017, Math.PI / 2, 0, 16);
  }

  // Roof beam over the bay with work lights underneath.
  box("armor", 0.33, 0.022, 0.1, 0, 0.185, -0.06);
  for (const x of [-0.08, 0, 0.08]) box("glow", 0.03, 0.003, 0.01, x, 0.173, -0.04);

  // Command tower aft: armoured base, stepped bridge, raked visor glowing cyan.
  box("armor", 0.34, 0.13, 0.13, 0, 0.12, -0.265);
  box("trim", 0.35, 0.01, 0.14, 0, 0.19, -0.265);
  box("armor", 0.26, 0.075, 0.1, 0, 0.23, -0.275);
  box("glass", 0.22, 0.03, 0.006, 0, 0.235, -0.218, -0.45);
  box("metal", 0.27, 0.008, 0.11, 0, 0.271, -0.275);
  for (const side of [-1, 1]) box("glass", 0.004, 0.02, 0.05, side * 0.131, 0.235, -0.27);

  // Twin autocannon on the bridge roof.
  cyl("metal", 0.03, 0.034, 0.012, -0.04, 0.281, -0.28, 0, 0, 16);
  box("armor", 0.05, 0.028, 0.06, -0.04, 0.3, -0.28);
  for (const dx of [-0.012, 0.012]) cyl("metal", 0.0045, 0.0045, 0.09, -0.04 + dx, 0.3, -0.21, Math.PI / 2, 0, 8);

  // Radar/antenna mast; the dish itself turns, built separately.
  cyl("metal", 0.005, 0.006, 0.06, CARRIER_RADAR.x, 0.305, CARRIER_RADAR.z, 0, 0, 8);
  cyl("metal", 0.0018, 0.0018, 0.1, -0.1, 0.32, -0.3, 0, 0, 5);
  cyl("metal", 0.0015, 0.0015, 0.07, 0.11, 0.31, -0.31, 0, 0, 5);
  bins.accent.push(placed(new SphereGeometry(0.006, 8, 6), -0.1, 0.372, -0.3));

  // Bow door frame either side of the ramp.
  for (const side of [-1, 1]) box("trim", 0.02, 0.1, 0.03, side * 0.162, 0.1, 0.285);
  return merge(bins);
};

/** Bow ramp, in hinge space: it hangs from the hinge along +Z and rotates about X. */
export const buildCarrierRamp = (): Record<CarrierRampKey, BufferGeometry> => {
  const bins: Bins<CarrierRampKey> = { armor: [], metal: [], hazard: [] };
  bins.armor.push(placed(new BoxGeometry(0.3, 0.022, 0.24), 0, 0, 0.12));
  for (let i = 1; i < 5; i += 1) bins.metal.push(placed(new BoxGeometry(0.25, 0.007, 0.01), 0, 0.014, i * 0.045));
  for (const side of [-1, 1]) {
    bins.hazard.push(placed(new BoxGeometry(0.022, 0.026, 0.24), side * 0.139, 0.002, 0.12));
    bins.metal.push(placed(new CylinderGeometry(0.008, 0.008, 0.05, 10), side * 0.1, 0, 0, 0, 0, Math.PI / 2));
  }
  bins.hazard.push(placed(new BoxGeometry(0.3, 0.026, 0.018), 0, 0.002, 0.235));
  return merge(bins);
};

export const buildRadarDish = (): BufferGeometry => {
  const dish = new SphereGeometry(0.03, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.32);
  dish.scale(1, 0.5, 1);
  dish.rotateX(Math.PI / 2);
  return dish;
};

const canvas2d = (width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null => {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  return ctx ? { canvas, ctx } : null;
};

const finish = (canvas: HTMLCanvasElement, repeat: boolean): Texture => {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
};

/** Gunmetal armour plating: panel seams, rivets and a little grime toward the bottom. */
export const createArmorTexture = (): Texture | null => {
  const made = canvas2d(128, 128);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = "#7b8a94";
  ctx.fillRect(0, 0, 128, 128);
  const panels: ReadonlyArray<[number, number, number, number, string]> = [[0, 0, 70, 52, "#84929c"], [70, 0, 58, 52, "#788690"], [0, 52, 44, 76, "#73818b"], [44, 52, 84, 76, "#808e98"]];
  for (const [x, y, w, h, colour] of panels) {
    ctx.fillStyle = colour;
    ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.strokeStyle = "#2c353c";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = "#3a454d";
    for (const [rx, ry] of [[x + 5, y + 5], [x + w - 5, y + 5], [x + 5, y + h - 5], [x + w - 5, y + h - 5]] as const) ctx.fillRect(rx - 1, ry - 1, 2, 2);
  }
  const grime = ctx.createLinearGradient(0, 70, 0, 128);
  grime.addColorStop(0, "rgba(20,24,28,0)");
  grime.addColorStop(1, "rgba(20,24,28,0.35)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, 128, 128);
  return finish(canvas, true);
};

/** Diamond-plate bay floor. */
export const createDeckTexture = (): Texture | null => {
  const made = canvas2d(64, 64);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = "#2a333a";
  ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = "#46525b";
  ctx.lineWidth = 1.5;
  for (let y = 0; y < 64; y += 8) {
    for (let x = (y / 8) % 2 === 0 ? 0 : 4; x < 64; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, y + 1);
      ctx.lineTo(x + 3, y + 4);
      ctx.stroke();
    }
  }
  const texture = finish(canvas, true);
  texture.repeat.set(3, 5);
  return texture;
};

/** Yellow and black hazard chevrons for the ramp edges. */
export const createHazardTexture = (): Texture | null => {
  const made = canvas2d(64, 64);
  if (!made) return null;
  const { canvas, ctx } = made;
  ctx.fillStyle = "#e3b326";
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = "#16191c";
  for (let i = -64; i < 128; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 8, 0);
    ctx.lineTo(i + 8 - 64, 64);
    ctx.lineTo(i - 64, 64);
    ctx.closePath();
    ctx.fill();
  }
  const texture = finish(canvas, true);
  texture.repeat.set(1, 3);
  return texture;
};

/** Churned white water behind the thrusters; row 0 is at the stern. */
export const createWakeTexture = (): Texture | null => {
  const made = canvas2d(64, 128);
  if (!made) return null;
  const { canvas, ctx } = made;
  // A soft churn band behind each thruster, spreading as it goes aft.
  for (const lane of [18, 46]) {
    for (let y = 0; y < 128; y += 2) {
      const t = y / 128;
      const half = 5 + t * 12;
      const band = ctx.createLinearGradient(lane - half, 0, lane + half, 0);
      band.addColorStop(0, "rgba(255,255,255,0)");
      band.addColorStop(0.5, `rgba(255,255,255,${0.75 * (1 - t) ** 1.3})`);
      band.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = band;
      ctx.fillRect(lane - half, y, half * 2, 2);
    }
  }
  // Foam flecks over the churn.
  for (let i = 0; i < 520; i += 1) {
    const r1 = Math.sin(i * 12.9898) * 43758.5453;
    const r2 = Math.sin(i * 78.233) * 12345.6789;
    const v = (r1 - Math.floor(r1)) ** 1.4;
    const lane = r2 - Math.floor(r2);
    const x = (lane < 0.5 ? 18 : 46) + ((lane * 2) % 1 - 0.5) * (12 + v * 36);
    ctx.fillStyle = `rgba(255,255,255,${(1 - v) * 0.9})`;
    ctx.beginPath();
    ctx.arc(x, v * 128, 1.5 + (1 - v) * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
};
