// Gilded crest relief (client-house-crest-relic.ts): turns a crest's
// rasterised layers into cast gold, lit like a polished relic. Pure maths on
// square alpha masks, so it is testable without a canvas.
//
// Height: the gold is domed from its edges (a rounded bevel over a distance
// field) with engraved grooves cut into it; gems sit in it as cabochons. Each
// frame reflects a studio of soft lights turning by `theta`, so a strip of
// frames played back and forth makes the light play over the metal.

export type ReliefLayers = {
  /** Size of each square mask, in pixels. */
  readonly size: number;
  /** Coverage of the gold, 0..1. */
  readonly gold: Float32Array;
  /** Coverage of the engraved grooves, 0..1 (cut into the gold). */
  readonly engrave?: Float32Array;
  /** Gems set in the gold, each its coverage and its colour. */
  readonly gems?: readonly { readonly mask: Float32Array; readonly color: readonly [number, number, number] }[];
};

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// One-dimensional squared distance transform (Felzenszwalb and Huttenlocher).
const edt1 = (f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void => {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    while (s <= z[k]!) {
      k--;
      s = (f[q]! + q * q - (f[v[k]!]! + v[k]! * v[k]!)) / (2 * q - 2 * v[k]!);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1]! < q) k++;
    d[q] = (q - v[k]!) ** 2 + f[v[k]!]!;
  }
};

/** Distance in pixels from each pixel to the nearest pixel outside `inside`. */
export const distanceInside = (mask: Float32Array, size: number, threshold = 0.5): Float32Array => {
  const g = new Float64Array(size * size);
  for (let i = 0; i < g.length; i++) g[i] = mask[i]! > threshold ? 1e20 : 0;
  const line = new Float64Array(size);
  const d = new Float64Array(size);
  const v = new Int32Array(size);
  const z = new Float64Array(size + 1);
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) line[y] = g[y * size + x]!;
    edt1(line, size, d, v, z);
    for (let y = 0; y < size; y++) g[y * size + x] = d[y]!;
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) line[x] = g[y * size + x]!;
    edt1(line, size, d, v, z);
    for (let x = 0; x < size; x++) g[y * size + x] = d[x]!;
  }
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = Math.sqrt(g[i]!);
  return out;
};

const boxBlur = (src: Float32Array, size: number, r: number): Float32Array => {
  const a = new Float32Array(size * size);
  const b = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx >= 0 && xx < size) { s += src[y * size + xx]!; n++; }
      }
      a[y * size + x] = s / n;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let s = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy >= 0 && yy < size) { s += a[yy * size + x]!; n++; }
      }
      b[y * size + x] = s / n;
    }
  }
  return b;
};

/** The studio: dark below, bright above, and three soft lights that turn with `theta`. */
export const studioLight = (rx: number, ry: number, theta: number): number => {
  const sky = clamp(0.5 - ry * 0.5);
  let v = mix(0.22, 0.62, Math.pow(sky, 1.3));
  const angle = Math.atan2(ry, rx);
  const reach = Math.hypot(rx, ry);
  const softbox = (at: number, elevation: number, width: number, strength: number): number => {
    const da = Math.abs(((angle - at + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    return strength * Math.exp(-((da / width) ** 2) - ((reach - elevation) / 0.18) ** 2);
  };
  v += softbox(-2.2 + theta, 0.62, 0.35, 1.7) + softbox(0.6 + theta, 0.75, 0.22, 1) + softbox(1.9 + theta * 0.6, 0.35, 0.5, 0.4);
  return v;
};

// Polished gold by how much light it reflects: deep bronze in shadow, pale gold to white-hot in the highlights.
const GOLD: readonly (readonly [number, number, number, number])[] = [
  [0, 72, 44, 8], [0.25, 168, 116, 26], [0.5, 238, 190, 72], [0.75, 255, 226, 130], [1, 255, 246, 194], [1.4, 255, 254, 244]
];

export const goldRamp = (k: number): [number, number, number] => {
  for (let i = 1; i < GOLD.length; i++) {
    const hi = GOLD[i]!;
    if (k <= hi[0]) {
      const lo = GOLD[i - 1]!;
      const t = clamp((k - lo[0]) / (hi[0] - lo[0]));
      return [mix(lo[1], hi[1], t), mix(lo[2], hi[2], t), mix(lo[3], hi[3], t)];
    }
  }
  const top = GOLD[GOLD.length - 1]!;
  return [top[1], top[2], top[3]];
};

type Surface = { readonly height: Float32Array; readonly gem: Int16Array; readonly cover: Float32Array; readonly rim: Float32Array };

/** Heights, gem indices and coverage for a crest's layers; shared by every frame. */
export const reliefSurface = (layers: ReliefLayers): Surface => {
  const { size, gold } = layers;
  const gems = layers.gems ?? [];
  const n = size * size;
  const bevel = size * 0.045;
  const inGold = distanceInside(gold, size);
  const height = new Float32Array(n);
  const gem = new Int16Array(n).fill(-1);
  const cover = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = clamp(inGold[i]! / bevel);
    height[i] = gold[i]! > 0.5 ? Math.sqrt(1 - (1 - t) ** 2) * bevel * 0.9 + Math.min(inGold[i]!, size * 0.1) * 0.25 : 0;
    cover[i] = gold[i]!;
  }
  if (layers.engrave) {
    const groove = boxBlur(layers.engrave, size, 1);
    for (let i = 0; i < n; i++) height[i] = height[i]! - groove[i]! * bevel * 0.75;
  }
  gems.forEach((g, index) => {
    const into = distanceInside(g.mask, size);
    const radius = size * 0.05;
    for (let i = 0; i < n; i++) {
      if (g.mask[i]! <= 0.5) continue;
      const t = clamp(into[i]! / radius);
      // A cabochon set a little proud of the gold round it.
      height[i] = Math.max(height[i]!, bevel * 0.4) + Math.sqrt(1 - (1 - t) ** 2) * radius * 0.9;
      gem[i] = index;
      cover[i] = Math.max(cover[i]!, g.mask[i]!);
    }
  });
  const smooth = boxBlur(boxBlur(height, size, 2), size, 1);
  // A dark bronze edge just outside the relief, so gold reads on a gold House colour.
  const outside = new Float32Array(n);
  for (let i = 0; i < n; i++) outside[i] = cover[i]! > 0.5 ? 0 : 1;
  const out = distanceInside(outside, size);
  const rim = new Float32Array(n);
  const reach = size * 0.022;
  for (let i = 0; i < n; i++) rim[i] = cover[i]! > 0.02 ? 0 : clamp(1 - out[i]! / reach) ** 0.7 * 0.95;
  return { height: smooth, gem, cover, rim };
};

/** One lit frame of a relief, RGBA, into `out` at column `frame` of a strip `frames` wide. */
export const shadeFrame = (layers: ReliefLayers, surface: Surface, theta: number, out: Uint8ClampedArray, frame: number, frames: number): void => {
  const { size } = layers;
  const gems = layers.gems ?? [];
  const { height, gem, cover, rim } = surface;
  const stride = size * frames;
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      const p = (y * stride + frame * size + x) * 4;
      if (cover[i]! > 0.02) {
        const nx = -(height[i + 1]! - height[i - 1]!) * 0.5;
        const ny = -(height[i + size]! - height[i - size]!) * 0.5;
        const len = Math.hypot(nx, ny, 1);
        const nz = 1 / len;
        // Reflect the view ray (straight in) about the normal.
        const rx = (2 * nz * nx) / len;
        const ry = (2 * nz * ny) / len;
        const light = studioLight(rx, ry, theta) * (0.85 + 0.15 * Math.pow(1 - nz, 3));
        const g = gem[i]!;
        let rgb: [number, number, number];
        if (g >= 0) {
          const [cr, cg, cb] = gems[g]!.color;
          // Deep colour in the body of the stone, lit from within where it is thickest, and a hard white glint where it catches a light.
          const body = 0.5 + light * 0.55 + clamp(nz * nz * nz - 0.6) * 0.9;
          const glint = clamp((light - 0.95) * 2.2);
          rgb = [mix(cr * body, 255, glint), mix(cg * body, 255, glint), mix(cb * body, 255, glint)];
        } else {
          rgb = goldRamp(light);
        }
        out[p] = rgb[0];
        out[p + 1] = rgb[1];
        out[p + 2] = rgb[2];
        out[p + 3] = 255 * cover[i]!;
      } else if (rim[i]! > 0) {
        out[p] = 42;
        out[p + 1] = 22;
        out[p + 2] = 4;
        out[p + 3] = 255 * rim[i]!;
      }
    }
  }
};

/** Every frame of a relief side by side: `frames` lights from one side to the other. */
export const reliefStrip = (layers: ReliefLayers, frames: number): Uint8ClampedArray<ArrayBuffer> => {
  const out = new Uint8ClampedArray(layers.size * layers.size * frames * 4);
  const surface = reliefSurface(layers);
  for (let f = 0; f < frames; f++) shadeFrame(layers, surface, -0.9 + (1.8 * f) / Math.max(1, frames - 1), out, f, frames);
  return out;
};
