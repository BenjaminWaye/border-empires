// Boulders and tree shadow shapes for the Diorama slice. These are the
// slice's own scatter pieces (not the game's structure models). The trees
// that are seen are crowns of leaf cards (diorama-leaf-card-trees.ts); the shapes here
// only cast their shadows.

import { type BufferGeometry, ConeGeometry, IcosahedronGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { valueNoise } from "./diorama-noise.js";

/** A lumpy ball of leaves. */
const leafLump = (radius: number, x: number, y: number, z: number, seed: number): BufferGeometry => {
  const geometry = new IcosahedronGeometry(radius, 1);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    const px = position.getX(i);
    const py = position.getY(i);
    const pz = position.getZ(i);
    const swell = 0.84 + 0.34 * valueNoise(px * 7 + seed, pz * 7 + py * 5, seed);
    position.setXYZ(i, px * swell + x, py * swell * 0.86 + y, pz * swell + z);
  }
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  return flat;
};

const merged = (parts: BufferGeometry[]): BufferGeometry => {
  const geometry = mergeGeometries(parts, false);
  for (const piece of parts) piece.dispose();
  if (!geometry) throw new Error("diorama flora: could not merge geometry");
  return geometry;
};

/** Shadow shape of the broadleaf sprite, for a tree of height 1: a wide,
 *  low, lumpy dome that reaches almost to the ground. Never drawn. */
export const dioramaBroadleafShadowGeometry = (): BufferGeometry =>
  merged([leafLump(0.44, 0, 0.5, 0, 11), leafLump(0.3, 0.26, 0.42, 0.08, 18), leafLump(0.29, -0.25, 0.44, -0.1, 25), leafLump(0.28, 0.03, 0.4, 0.27, 32), leafLump(0.28, -0.05, 0.42, -0.26, 39)]);

/** Shadow shape of the fir sprite, for a tree of height 1: one full cone. */
export const dioramaConiferShadowGeometry = (): BufferGeometry => {
  const cone = new ConeGeometry(0.27, 0.92, 10).translate(0, 0.54, 0);
  const flat = cone.toNonIndexed();
  cone.dispose();
  return flat;
};

/** A boulder: a ball cut by a few planes into flat faces, half sunk. Keeps
 *  the ball's own texture coordinates for the scanned rock texture. */
export const dioramaBoulderGeometry = (): BufferGeometry => {
  const geometry = new IcosahedronGeometry(0.5, 2);
  const position = geometry.getAttribute("position");
  const cuts: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.3, 0.9, 0.2, 0.36], [-0.7, 0.5, 0.3, 0.38], [0.6, 0.3, -0.7, 0.4], [-0.2, 0.4, 0.85, 0.41], [0.8, 0.2, 0.5, 0.42], [-0.5, 0.3, -0.75, 0.4]
  ];
  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    let z = position.getZ(i);
    for (const [cx, cy, cz, limit] of cuts) {
      const length = Math.hypot(cx, cy, cz);
      const over = (x * cx + y * cy + z * cz) / length - limit;
      if (over <= 0) continue;
      x -= (cx / length) * over;
      y -= (cy / length) * over;
      z -= (cz / length) * over;
    }
    const rough = 0.94 + 0.12 * valueNoise(x * 6 + 3, z * 6 + y * 4, 5);
    position.setXYZ(i, x * rough * 1.15, Math.max(-0.16, y * rough * 0.8), z * rough);
  }
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  return flat;
};
