// The rock of the massif as its own mesh. A smooth, dense surface can only
// have slabs painted on it; real rock reads as stone because it is made of
// flat faces that meet in hard edges. So this mesh is deliberately coarse and
// flat-shaded: every triangle is one slab face with its own shade, and the
// surface pattern is laid out per face, so it never stretches on a cliff.

import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { dioramaHeightAt, DIORAMA_ROCK_PEDESTAL } from "./diorama-height.js";
import { dioramaMassifAt } from "./diorama-massif.js";

/** Rock region in tiles; the same rectangle the massif bake covers. */
const MIN_X = -9;
const MIN_Z = -7;
const MAX_X = 11;
const MAX_Z = 8;
/** Distance between rock vertices: the size of a slab face. */
const SPACING = 0.3;
const JITTER = 0.34;

const hash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

type RockVertex = { readonly x: number; readonly y: number; readonly z: number; readonly inside: boolean; readonly rise: number };

const rockVertex = (i: number, j: number): RockVertex => {
  const x = MIN_X + (i + (hash(i, j, 1) - 0.5) * JITTER * 2) * SPACING;
  const z = MIN_Z + (j + (hash(i, j, 2) - 0.5) * JITTER * 2) * SPACING;
  const here = dioramaMassifAt(x, z);
  const ground = dioramaHeightAt(x, z);
  if (here.rock < 0.3 || here.rise < 0.08) return { x, y: ground - 0.3, z, inside: false, rise: 0 };
  // Take the highest rock nearby, so a coarse mesh keeps its peaks.
  let rise = here.rise;
  for (const [dx, dz] of [[0.08, 0], [-0.08, 0], [0, 0.08], [0, -0.08]] as const) rise = Math.max(rise, dioramaMassifAt(x + dx, z + dz).rise);
  // Blocks stand a little proud or sit a little low, never on one smooth sheet.
  const block = 1 + (hash(i, j, 3) - 0.45) * 0.05;
  return { x, y: ground - here.rise * DIORAMA_ROCK_PEDESTAL + rise * 0.98 * block, z, inside: true, rise };
};

const createGeometry = (): BufferGeometry => {
  const columns = Math.ceil((MAX_X - MIN_X) / SPACING) + 1;
  const rows = Math.ceil((MAX_Z - MIN_Z) / SPACING) + 1;
  const grid: RockVertex[] = [];
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < columns; i += 1) grid.push(rockVertex(i, j));
  const at = (i: number, j: number): RockVertex => grid[Math.max(0, Math.min(rows - 1, j)) * columns + Math.max(0, Math.min(columns - 1, i))] as RockVertex;
  // How far each vertex sits below its neighbours: gullies and corners.
  const hollowAt = (i: number, j: number): number => {
    const around = (at(i - 1, j).y + at(i + 1, j).y + at(i, j - 1).y + at(i, j + 1).y) / 4;
    return Math.max(0, Math.min(1, (around - at(i, j).y) * 1.6));
  };
  // The smooth shape under the facets, to round the lighting a little so the
  // rock does not read as folded paper.
  const smoothAt = (i: number, j: number): readonly [number, number, number] => {
    const dx = (at(i + 1, j).y - at(i - 1, j).y) / (2 * SPACING);
    const dz = (at(i, j + 1).y - at(i, j - 1).y) / (2 * SPACING);
    const length = Math.hypot(dx, 1, dz);
    return [-dx / length, 1 / length, -dz / length];
  };
  const smooth: number[] = [];
  const positions: number[] = [];
  const faces: number[] = [];
  const shade: number[] = [];
  const pushTriangle = (corners: ReadonlyArray<readonly [number, number]>, faceId: number): void => {
    const tone = hash(faceId, 17, 5);
    const grey = hash(faceId, 29, 6);
    for (const [i, j] of corners) {
      const v = at(i, j);
      positions.push(v.x, v.y, v.z);
      faces.push(tone, grey);
      shade.push(hollowAt(i, j), v.rise);
      smooth.push(...smoothAt(i, j));
    }
  };
  let faceId = 0;
  for (let j = 0; j < rows - 1; j += 1) {
    for (let i = 0; i < columns - 1; i += 1) {
      const a = at(i, j);
      const b = at(i + 1, j);
      const c = at(i, j + 1);
      const d = at(i + 1, j + 1);
      if (!a.inside && !b.inside && !c.inside && !d.inside) continue;
      // Split each cell along its shorter diagonal in height, so edges follow
      // ridges and gullies and do not saw across them.
      if (Math.abs(a.y - d.y) < Math.abs(b.y - c.y)) {
        pushTriangle([[i, j], [i, j + 1], [i + 1, j + 1]], faceId);
        pushTriangle([[i, j], [i + 1, j + 1], [i + 1, j]], faceId + 1);
      } else {
        pushTriangle([[i, j], [i, j + 1], [i + 1, j]], faceId);
        pushTriangle([[i + 1, j], [i, j + 1], [i + 1, j + 1]], faceId + 1);
      }
      faceId += 2;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("aFace", new BufferAttribute(new Float32Array(faces), 2));
  geometry.setAttribute("aShade", new BufferAttribute(new Float32Array(shade), 2));
  geometry.setAttribute("aSmooth", new BufferAttribute(new Float32Array(smooth), 3));
  geometry.computeVertexNormals();
  return geometry;
};

const FRAGMENT_HEAD = /* glsl */ `
varying vec3 vRockPos;
varying vec2 vRockFace;
varying vec2 vRockShade;
varying vec3 vRockSmooth;
uniform vec3 uRock; uniform vec3 uRockDark; uniform vec3 uScree; uniform vec3 uGrass;
vec3 rockFaceN; vec3 rockU; vec3 rockV; vec2 rockUv;
${DIORAMA_GLSL_NOISE}
${DIORAMA_GLSL_CLOUDS}
// Cells of broken stone on a face. xy = cell id, z = distance to a crack.
vec3 rockSlab(vec2 q) {
  vec2 cell = floor(q);
  vec2 f = fract(q);
  float f1 = 8.0;
  float f2 = 8.0;
  vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 d = g + vec2(dioHash(cell + g), dioHash(cell + g + 17.3)) - f;
      float dist = max(abs(d.x), abs(d.y)) * 0.7 + (abs(d.x) + abs(d.y)) * 0.3;
      if (dist < f1) { f2 = f1; f1 = dist; id = cell + g; } else if (dist < f2) { f2 = dist; }
    }
  }
  return vec3(id, f2 - f1);
}
`;

const FRAGMENT_COLOUR = /* glsl */ `#include <color_fragment>
{
  // The face this pixel is on, and a flat grid laid on that face.
  rockFaceN = normalize(cross(dFdx(vRockPos), dFdy(vRockPos)));
  if (rockFaceN.y < 0.0) rockFaceN = -rockFaceN;
  rockU = normalize(cross(vec3(0.0, 1.0, 0.0), rockFaceN) + vec3(0.0001, 0.0, 0.0));
  rockV = cross(rockFaceN, rockU);
  // Triangles that lie in one plane share a key, so they read as one slab.
  vec3 plane = floor(rockFaceN * 5.0 + 0.5);
  float planeTone = dioHash(plane.xz + plane.y * 7.3);
  rockUv = vec2(dot(vRockPos, rockU), dot(vRockPos, rockV)) + planeTone * 37.0;
  vec2 p = vRockPos.xz;
  float steep = 1.0 - rockFaceN.y;
  vec3 slabA = rockSlab(rockUv * 2.3);
  vec3 slabB = rockSlab(rockUv * 6.5 + 13.0);
  // Stone colour: grey-brown, with whole areas of paler and darker grey.
  vec3 col = mix(uRockDark, uRock, 0.5 + 0.2 * dioFbm(p * 2.4) + 0.14 * dioNoise(rockUv * 34.0));
  float grey = dot(col, vec3(0.33));
  col = mix(col, vec3(grey) * vec3(0.98, 1.0, 1.04) * 1.1, smoothstep(0.45, 0.7, dioFbm(p * 0.55 + 71.0)) * 0.75);
  col = mix(col, vec3(grey) * 0.7, smoothstep(0.55, 0.8, dioFbm(p * 1.3 + 19.0)) * 0.55);
  // Each face, and each broken piece on it, is its own shade.
  col *= 0.84 + 0.3 * planeTone;
  col *= 0.97 + 0.06 * vRockFace.x;
  col *= 0.88 + 0.24 * dioHash(slabA.xy);
  col *= 0.95 + 0.1 * dioHash(slabB.xy);
  // Bedding: faint layers that run level through the whole rock.
  float bed = dioNoise(vec2(vRockPos.y * 11.0 + dioNoise(p * 0.7) * 2.0, dot(p, vec2(0.3, 0.2))));
  col *= 0.93 + 0.14 * bed * smoothstep(0.15, 0.5, steep);
  // Cracks, pits and pale chips.
  float keep = smoothstep(0.3, 0.7, dioFbm(p * 1.7 + 41.0));
  col *= 1.0 - max((1.0 - smoothstep(0.0, 0.05, slabA.z)) * 0.5 * keep, (1.0 - smoothstep(0.0, 0.06, slabB.z)) * 0.2);
  col *= 1.0 - 0.2 * smoothstep(0.72, 0.9, dioNoise(rockUv * 60.0));
  col += 0.045 * smoothstep(0.82, 0.95, dioNoise(rockUv * 95.0 + 4.0));
  // Cliffs are darker than slopes; gullies sit in shade.
  col *= mix(1.08, 0.88, smoothstep(0.25, 0.8, steep));
  col *= 1.0 - 0.6 * vRockShade.x;
  // Gravel gathers on gentle faces low down; grass takes the gentle tops.
  float gentle = 1.0 - smoothstep(0.1, 0.3, steep);
  vec3 screeCol = uScree * (0.86 + 0.2 * dioNoise(p * 26.0));
  col = mix(col, screeCol, gentle * (1.0 - smoothstep(0.3, 1.1, vRockShade.y)) * 0.85);
  col = mix(col, uGrass * (0.85 + 0.3 * dioNoise(p * 9.0)), gentle * smoothstep(0.9, 1.6, vRockShade.y) * smoothstep(0.4, 0.6, dioFbm(p * 1.4 + 13.0)) * 0.9);
  // Warm where the sun falls, cool where the sky fills in.
  float facing = dot(normalize(mix(rockFaceN, normalize(vRockSmooth), 0.4)), normalize(vec3(-17.0, 24.0, 9.0)));
  col *= mix(vec3(0.76, 0.83, 0.98), vec3(1.1, 1.03, 0.9), smoothstep(0.25, 0.75, facing));
  diffuseColor.rgb = col * dioCloudShade(p);
}`;

const FRAGMENT_NORMAL = /* glsl */ `#include <normal_fragment_maps>
{
  // Broken pieces lean a little off the face they sit on, and the stone has
  // a fine tooth. Laid out per face, so it never smears.
  vec3 slabA = rockSlab(rockUv * 2.3);
  vec3 slabB = rockSlab(rockUv * 6.5 + 13.0);
  vec2 lean = (vec2(dioHash(slabA.xy + 3.1), dioHash(slabA.xy + 9.7)) - 0.5) * 0.34
    + (vec2(dioHash(slabB.xy + 3.1), dioHash(slabB.xy + 9.7)) - 0.5) * 0.24;
  vec2 gp = rockUv * 48.0;
  float n0 = dioNoise(gp);
  lean += vec2(dioNoise(gp + vec2(0.6, 0.0)) - n0, dioNoise(gp + vec2(0.0, 0.6)) - n0) * 0.4;
  float fade = 1.0 - smoothstep(20.0, 48.0, length(vViewPosition));
  vec3 tilt = (rockU * lean.x + rockV * lean.y) * fade;
  vec3 rounded = normalize((viewMatrix * vec4(normalize(vRockSmooth), 0.0)).xyz);
  normal = normalize(mix(normal, rounded, 0.25) + (viewMatrix * vec4(tilt, 0.0)).xyz);
}`;

export type DioramaRock = { readonly mesh: Mesh; readonly triangles: number; readonly dispose: () => void };

export const createDioramaRock = (clouds: DioramaCloudUniforms): DioramaRock => {
  const geometry = createGeometry();
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, flatShading: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clouds, {
      uRock: { value: new Color("#c0ae95") },
      uRockDark: { value: new Color("#5b544c") },
      uScree: { value: new Color("#b8a98f") },
      uGrass: { value: new Color("#6f9a47") }
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aFace;\nattribute vec2 aShade;\nattribute vec3 aSmooth;\nvarying vec3 vRockSmooth;\nvarying vec3 vRockPos;\nvarying vec2 vRockFace;\nvarying vec2 vRockShade;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRockPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvRockFace = aFace;\nvRockShade = aShade;\nvRockSmooth = aSmooth;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", FRAGMENT_COLOUR)
      .replace("#include <normal_fragment_maps>", FRAGMENT_NORMAL);
  };
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = "diorama-rock";
  return {
    mesh,
    triangles: (geometry.getAttribute("position").count / 3) | 0,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    }
  };
};
