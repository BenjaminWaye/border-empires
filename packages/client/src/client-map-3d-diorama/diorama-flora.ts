// Tree and boulder shapes for the Diorama slice. These are the slice's own
// scatter pieces (not the game's structure models): lush rounded broadleaf
// crowns, dark tiered conifers and angular boulders, sized against the town
// model so a tree is about as tall as a house.

import { BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { valueNoise } from "./diorama-noise.js";

type Shade = { readonly low: string; readonly high: string };

/** Colours a part from `low` at its foot to `high` at its top, with mottling,
 *  and gives it soft normals that swell out from `centre`, so a crown made of
 *  several lumps is lit as one rounded mass rather than as facets. */
const part = (geometry: BufferGeometry, shade: Shade, centre: readonly [number, number, number] | undefined, seed: number): BufferGeometry => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const position = flat.getAttribute("position");
  const low = new Color(shade.low);
  const high = new Color(shade.high);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    minY = Math.min(minY, position.getY(i));
    maxY = Math.max(maxY, position.getY(i));
  }
  const colors = new Float32Array(position.count * 3);
  const normals = new Float32Array(position.count * 3);
  const mixed = new Color();
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const t = (y - minY) / Math.max(1e-5, maxY - minY);
    const mottle = valueNoise(x * 9 + seed, z * 9 + y * 7, seed) - 0.5;
    mixed.copy(low).lerp(high, Math.max(0, Math.min(1, t * t * 0.95 + 0.05 + mottle * 0.4)));
    colors[i * 3] = mixed.r;
    colors[i * 3 + 1] = mixed.g;
    colors[i * 3 + 2] = mixed.b;
    if (centre) {
      const nx = x - centre[0];
      const ny = y - centre[1];
      const nz = z - centre[2];
      const length = Math.hypot(nx, ny, nz) || 1;
      normals[i * 3] = nx / length;
      normals[i * 3 + 1] = ny / length;
      normals[i * 3 + 2] = nz / length;
    }
  }
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  if (centre) flat.setAttribute("normal", new BufferAttribute(normals, 3));
  else flat.computeVertexNormals();
  return flat;
};

const merged = (parts: BufferGeometry[]): BufferGeometry => {
  const geometry = mergeGeometries(parts, false);
  for (const piece of parts) piece.dispose();
  if (!geometry) throw new Error("diorama flora: could not merge geometry");
  return geometry;
};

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
  return geometry;
};

const TRUNK: Shade = { low: "#3f3024", high: "#6a5138" };

/** Unit-height broadleaf: a short trunk under a crown of six lumps. */
export const dioramaBroadleafGeometry = (): BufferGeometry => {
  const crown: Shade = { low: "#12331a", high: "#4a8632" };
  const centre = [0, 0.5, 0] as const;
  const lumps: ReadonlyArray<readonly [number, number, number, number]> = [
    [0.3, 0, 0.56, 0], [0.22, 0.2, 0.62, 0.08], [0.21, -0.19, 0.6, -0.1], [0.2, 0.04, 0.6, 0.21], [0.19, -0.05, 0.62, -0.2], [0.2, 0.02, 0.82, 0.01]
  ];
  return merged([
    part(new CylinderGeometry(0.04, 0.06, 0.36, 6).translate(0, 0.18, 0), TRUNK, undefined, 1),
    ...lumps.map(([radius, x, y, z], index) => part(leafLump(radius, x, y, z, 11 + index * 7), crown, centre, 11 + index * 7))
  ]);
};

/** Unit-height conifer: a trunk and five drooping tiers, pale at their tips. */
export const dioramaConiferGeometry = (): BufferGeometry => {
  const needles: Shade = { low: "#2f6a3d", high: "#123324" };
  const tiers: ReadonlyArray<readonly [number, number, number]> = [[0.27, 0.3, 0.3], [0.23, 0.28, 0.46], [0.18, 0.26, 0.62], [0.13, 0.24, 0.77], [0.08, 0.2, 0.9]];
  return merged([
    part(new CylinderGeometry(0.03, 0.05, 0.24, 6).translate(0, 0.12, 0), TRUNK, undefined, 2),
    ...tiers.map(([radius, height, y], index) => part(new ConeGeometry(radius, height, 9).rotateY(index * 0.7).translate(0, y, 0), needles, [0, y - height * 0.9, 0], 31 + index))
  ]);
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
