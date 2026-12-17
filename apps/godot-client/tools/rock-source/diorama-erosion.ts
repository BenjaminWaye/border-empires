// Droplet erosion on a height grid. Rain runs downhill, cuts gullies where it
// speeds up and drops sediment where it slows, which is what gives real rock
// its branching ridges and the fans of scree at its foot. Deterministic: the
// same seed always carves the same mountain.

export type ErosionResult = {
  /** Carved heights, same layout as the input. */
  readonly height: Float32Array;
  /** How much sediment settled in each cell (scree and gravel). */
  readonly sediment: Float32Array;
  /** How much water ran through each cell (gullies and streaks). */
  readonly flow: Float32Array;
};

export type ErosionOptions = {
  readonly width: number;
  readonly depth: number;
  readonly droplets: number;
  readonly seed: number;
  /** Cells that may be carved; elsewhere water only deposits. */
  readonly carvable: (index: number) => boolean;
};

const INERTIA = 0.06;
const CAPACITY = 2.2;
const MIN_CAPACITY = 0.012;
const ERODE = 0.12;
const DEPOSIT = 0.28;
const EVAPORATE = 0.018;
const GRAVITY = 4;
const LIFETIME = 40;
const BRUSH = 2;

const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const erodeHeightGrid = (source: Float32Array, options: ErosionOptions): ErosionResult => {
  const { width, depth } = options;
  const height = Float32Array.from(source);
  const sediment = new Float32Array(source.length);
  const flow = new Float32Array(source.length);
  // Brush cells and weights never change, so work them out once.
  const brushOffsets: number[] = [];
  const brushWeights: number[] = [];
  let brushTotal = 0;
  for (let bz = -BRUSH; bz <= BRUSH; bz += 1) {
    for (let bx = -BRUSH; bx <= BRUSH; bx += 1) {
      const weight = Math.max(0, BRUSH + 1 - Math.hypot(bx, bz));
      if (weight <= 0) continue;
      brushOffsets.push(bx, bz);
      brushWeights.push(weight);
      brushTotal += weight;
    }
  }
  const random = seededRandom(options.seed);

  const sample = (x: number, z: number): { h: number; gx: number; gz: number } => {
    const cx = Math.floor(x);
    const cz = Math.floor(z);
    const u = x - cx;
    const v = z - cz;
    const i = cz * width + cx;
    const nw = height[i] ?? 0;
    const ne = height[i + 1] ?? 0;
    const sw = height[i + width] ?? 0;
    const se = height[i + width + 1] ?? 0;
    return {
      h: nw * (1 - u) * (1 - v) + ne * u * (1 - v) + sw * (1 - u) * v + se * u * v,
      gx: (ne - nw) * (1 - v) + (se - sw) * v,
      gz: (sw - nw) * (1 - u) + (se - ne) * u
    };
  };

  for (let d = 0; d < options.droplets; d += 1) {
    let x = 1 + random() * (width - 3);
    let z = 1 + random() * (depth - 3);
    let dirX = 0;
    let dirZ = 0;
    let speed = 1;
    let water = 1;
    let load = 0;
    for (let life = 0; life < LIFETIME; life += 1) {
      const cx = Math.floor(x);
      const cz = Math.floor(z);
      const here = sample(x, z);
      dirX = dirX * INERTIA - here.gx * (1 - INERTIA);
      dirZ = dirZ * INERTIA - here.gz * (1 - INERTIA);
      const length = Math.hypot(dirX, dirZ);
      if (length < 1e-9) break;
      dirX /= length;
      dirZ /= length;
      const nx = x + dirX;
      const nz = z + dirZ;
      if (nx < 1 || nz < 1 || nx >= width - 2 || nz >= depth - 2) break;
      const drop = sample(nx, nz).h - here.h;
      const capacity = Math.max(-drop * speed * water * CAPACITY, MIN_CAPACITY);
      const u = x - cx;
      const v = z - cz;
      const index = cz * width + cx;
      if (load > capacity || drop > 0) {
        // Slowing down or running uphill: leave sediment behind.
        const amount = drop > 0 ? Math.min(drop, load) : (load - capacity) * DEPOSIT;
        load -= amount;
        const parts: ReadonlyArray<readonly [number, number]> = [
          [index, (1 - u) * (1 - v)], [index + 1, u * (1 - v)], [index + width, (1 - u) * v], [index + width + 1, u * v]
        ];
        for (const [cell, weight] of parts) {
          height[cell] = (height[cell] ?? 0) + amount * weight;
          sediment[cell] = (sediment[cell] ?? 0) + amount * weight;
        }
      } else {
        // Room to carry more: cut the ground in a small brush around the drop.
        const amount = Math.min((capacity - load) * ERODE, -drop);
        for (let k = 0; k < brushWeights.length; k += 1) {
          const px = cx + (brushOffsets[k * 2] ?? 0);
          const pz = cz + (brushOffsets[k * 2 + 1] ?? 0);
          if (px < 0 || pz < 0 || px >= width || pz >= depth) continue;
          const cell = pz * width + px;
          if (!options.carvable(cell)) continue;
          const cut = Math.min(height[cell] ?? 0, (amount * (brushWeights[k] ?? 0)) / brushTotal);
          height[cell] = (height[cell] ?? 0) - cut;
          load += cut;
        }
      }
      flow[index] = (flow[index] ?? 0) + water;
      speed = Math.sqrt(Math.max(0, speed * speed + -drop * GRAVITY));
      water *= 1 - EVAPORATE;
      x = nx;
      z = nz;
    }
  }
  return { height: relaxed(height, width, depth), sediment, flow };
};

/** One gentle smoothing pass: erosion leaves single-cell needles that no real
 *  rock would hold; this lets them slump without filling the gullies. */
const relaxed = (height: Float32Array, width: number, depth: number): Float32Array => {
  const out = Float32Array.from(height);
  for (let z = 1; z < depth - 1; z += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const i = z * width + x;
      const around = ((height[i - 1] ?? 0) + (height[i + 1] ?? 0) + (height[i - width] ?? 0) + (height[i + width] ?? 0)) / 4;
      const here = height[i] ?? 0;
      // Peaks that stand far above their neighbours slump most.
      const excess = Math.max(0, here - around);
      out[i] = here - excess * 0.3 + (around - here) * 0.05;
    }
  }
  return out;
};
