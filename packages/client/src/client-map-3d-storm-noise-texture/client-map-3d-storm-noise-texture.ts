// The value-noise lattice behind the unexplored storm and the fogged mist,
// baked into a small texture once instead of hashed per pixel.
//
// Why: both sheets cover most of the screen (for a new player, nearly all of
// it), and every pixel ran three 4-octave fbm calls each -- 48 integer lattice
// hashes per sheet per pixel, every frame, plus the same edge noise again in
// every material clipped or hazed by the fog. Measured on an M1 Max that was
// ~70% of the whole 3D frame's GPU time; on integrated laptop graphics it is
// what pinned the GPU. One bilinear texture read per octave replaces four
// hashes; on the same machine the two sheets' GPU time fell by roughly half
// to two thirds (A/B timer queries, same frame).
//
// The texel at (x, y) holds latticeHash2(x, y) (client-map-3d-lattice-hash-
// glsl.ts), so the lattice is the same integer hash the shaders used, only
// tiled every STORM_NOISE_SIZE cells. The shader keeps value noise's
// smoothstep interpolation by sampling at floor(p) + smoothstep(fract(p)):
// the hardware's bilinear filter then blends the four corners with the eased
// weights. That read is continuous across cell edges by construction -- both
// cells sample the same coordinate on their shared edge -- so it keeps the
// guarantee the integer hash was introduced for (no offset cell-sized
// rectangles on mobile GPUs that round a shared corner differently).

import { DataTexture, LinearFilter, RedFormat, RepeatWrapping, UnsignedByteType, type IUniform } from "three";

/** Lattice cells before the noise repeats. A power of two, so REPEAT wraps exactly. */
export const STORM_NOISE_SIZE = 256;

/** JS port of LATTICE_HASH_GLSL's latticeHashMix (uint32 maths). */
const latticeHashMix = (input: number): number => {
  let h = input >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
};

/** latticeHash2 for a non-negative integer lattice point, as the raw uint32. */
export const latticeHash2Uint = (x: number, y: number): number =>
  latticeHashMix((Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801)) >>> 0);

/** The texture's bytes: row-major, one byte (the hash's top 8 bits) per lattice point. */
export const stormNoiseTexels = (): Uint8Array => {
  const data = new Uint8Array(STORM_NOISE_SIZE * STORM_NOISE_SIZE);
  for (let y = 0; y < STORM_NOISE_SIZE; y += 1) {
    for (let x = 0; x < STORM_NOISE_SIZE; x += 1) data[y * STORM_NOISE_SIZE + x] = latticeHash2Uint(x, y) >>> 24;
  }
  return data;
};

const createStormNoiseTexture = (): DataTexture => {
  const texture = new DataTexture(stormNoiseTexels(), STORM_NOISE_SIZE, STORM_NOISE_SIZE, RedFormat, UnsignedByteType);
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  // Bilinear is what does the interpolation (see the module comment). No
  // mipmaps: the procedural noise had none either, and mipmapping would blur
  // the lattice toward grey at a distance.
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
};

let sharedUniform: IUniform<DataTexture> | undefined;

/**
 * The `uStormNoise` uniform every shader carrying STORM_FIELD_GLSL needs.
 * One texture and one uniform object for the whole renderer: it never
 * changes, so sharing it costs nothing and uploads it once.
 */
export const stormNoiseUniform = (): IUniform<DataTexture> => {
  sharedUniform ??= { value: createStormNoiseTexture() };
  return sharedUniform;
};
