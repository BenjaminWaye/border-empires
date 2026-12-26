// A small builder for a building skin's extra detail: axis-aligned boxes
// merged into one non-indexed geometry with a `color` (a shade the material's
// colour multiplies) and a `skinGlow` (how strongly the part emits the skin's
// light; skin-glow-material.ts), and soft quads for the additive glow halo
// round each light strip (a shade fading to black at the quad's edges, which
// adds nothing, so the halo has no hard rim).
import { BufferAttribute, BufferGeometry } from "three";

type Vec3 = readonly [number, number, number];

export type SkinBox = {
  /** Size along x, y, z. */
  readonly size: Vec3;
  /** Centre. */
  readonly at: Vec3;
  /** Diffuse shade, multiplied by the material colour (1 = the material's own colour). */
  readonly shade: number;
  /** Light the part gives off, 0 for none. */
  readonly glow?: number;
};

// Each face: its normal axis and sign, then the two in-plane axes in an order that winds it outward.
const FACES: ReadonlyArray<readonly [number, 1 | -1, number, number]> = [
  [0, 1, 1, 2], [0, -1, 2, 1], [1, 1, 2, 0], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 1, 0]
];

export const buildSkinBoxes = (boxes: readonly SkinBox[]): BufferGeometry => {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const glows: number[] = [];
  const corner = [0, 0, 0];
  for (const box of boxes) {
    for (const [axis, sign, u, v] of FACES) {
      const quad: number[][] = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        corner[axis] = box.at[axis]! + (sign * box.size[axis]!) / 2;
        corner[u] = box.at[u]! + (su * box.size[u]!) / 2;
        corner[v] = box.at[v]! + (sv * box.size[v]!) / 2;
        quad.push([corner[0]!, corner[1]!, corner[2]!]);
      }
      for (const index of [0, 1, 2, 0, 2, 3]) {
        positions.push(...quad[index]!);
        normals.push(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
        colors.push(box.shade, box.shade, box.shade);
        glows.push(box.glow ?? 0);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute("skinGlow", new BufferAttribute(new Float32Array(glows), 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
};

export type SkinHaloQuad = {
  /** Centre of the quad. */
  readonly at: Vec3;
  /** Half-extent along the strip (the axis named by `along`). */
  readonly halfLength: number;
  /** Half-extent across the strip: the halo fades to nothing over this. */
  readonly halfWidth: number;
  /** The strip's direction and the axis the quad faces. */
  readonly along: 0 | 1 | 2;
  readonly facing: 0 | 1 | 2;
  /** Brightness at the strip's centre line. */
  readonly strength: number;
};

/** Soft halo quads: bright along their centre line, black at both long edges. Double-sided in the material. */
export const buildSkinHalos = (quads: readonly SkinHaloQuad[]): BufferGeometry => {
  const positions: number[] = [];
  const colors: number[] = [];
  const point = [0, 0, 0];
  for (const quad of quads) {
    const across = 3 - quad.along - quad.facing;
    // Three rows across the strip: edge, centre, edge; two triangles between each pair of rows.
    const rows = [-1, 0, 1].map((row) => {
      const shade = row === 0 ? quad.strength : 0;
      return [-1, 1].map((end) => {
        point[quad.facing] = quad.at[quad.facing]!;
        point[quad.along] = quad.at[quad.along]! + end * quad.halfLength;
        point[across] = quad.at[across]! + row * quad.halfWidth;
        return { p: [point[0]!, point[1]!, point[2]!], shade };
      });
    });
    for (let r = 0; r < 2; r += 1) {
      const [a, b] = rows[r]!;
      const [c, d] = rows[r + 1]!;
      for (const vertex of [a!, b!, d!, a!, d!, c!]) {
        positions.push(...vertex.p);
        colors.push(vertex.shade, vertex.shade, vertex.shade);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
};
