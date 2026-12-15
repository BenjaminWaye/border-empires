// Unexplored land in the Diorama direction is hidden under a cloud deck seen
// from above (docs/visual-upgrade/art-directions-2.md, direction 3): one
// continuous billowing sheet, white on white with soft blue creases, that
// sinks and thins to mist at its edge. It only ever lies on unexplored
// ground, so it cannot cover an ownership line.

import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial } from "three";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { fbm, smoothstep } from "./diorama-noise.js";
import { dioramaUnexploredDepth } from "./diorama-slice-map.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaFogBank = { readonly mesh: Mesh; readonly tick: (seconds: number) => void; readonly dispose: () => void };

const STEP = 0.1;
const MARGIN = -0.35;

const cellHash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

/** A field of round domes packed against each other with pinched creases
 *  between them, which is how heaped cloud tops look from above. */
const domes = (x: number, z: number, seed: number): number => {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  let nearest = 9;
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const px = cx + dx + cellHash(cx + dx, cz + dz, seed);
      const pz = cz + dz + cellHash(cx + dx, cz + dz, seed + 1);
      nearest = Math.min(nearest, (x - px) * (x - px) + (z - pz) * (z - pz));
    }
  }
  return Math.max(0, 1 - nearest * 1.7);
};

const billow = (x: number, z: number): number => {
  // Bend the sample point so the domes are not laid on a grid.
  const wx = x + (fbm(x * 0.45, z * 0.45, 3, 7) - 0.5) * 1.8;
  const wz = z + (fbm(x * 0.45 + 9, z * 0.45 + 4, 3, 8) - 0.5) * 1.8;
  return (domes(wx * 0.4, wz * 0.4, 21) + domes(wx * 0.95, wz * 0.95, 31) * 0.45 + domes(wx * 2.3, wz * 2.3, 41) * 0.14) / 1.59;
};

export const createDioramaFogBank = (bounds: DioramaBounds): DioramaFogBank => {
  const columns = Math.ceil((bounds.maxX - bounds.minX) / STEP) + 1;
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / STEP) + 1;
  const slot = new Int32Array(columns * rows).fill(-1);
  const positions: number[] = [];
  const shades: number[] = [];
  // Rows run far to near, so the sheet blends back to front from the camera.
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = bounds.minX + column * STEP;
      const z = bounds.minZ + row * STEP;
      // The mist reaches a little past the unexplored line before it is gone.
      const depth = dioramaUnexploredDepth(x, z) + 0.5;
      if (depth < MARGIN) continue;
      const body = smoothstep(0, 2.4, depth);
      const lump = billow(x, z);
      const swell = fbm(x * 0.22, z * 0.22, 3, 91);
      // Here and there the deck heaps up into taller towers.
      const tower = smoothstep(0.5, 0.75, swell);
      const height = 0.08 + body * (0.45 + swell * 0.7 + tower * 0.45) + lump * (0.12 + (0.9 + tower * 0.3) * body);
      slot[row * columns + column] = positions.length / 3;
      positions.push(x, height, z);
      shades.push(lump, smoothstep(MARGIN, 2.6, depth));
    }
  }
  const indices: number[] = [];
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const a = slot[row * columns + column] ?? -1;
      const b = slot[row * columns + column + 1] ?? -1;
      const c = slot[(row + 1) * columns + column] ?? -1;
      const d = slot[(row + 1) * columns + column + 1] ?? -1;
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute("aShade", new BufferAttribute(new Float32Array(shades), 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const time = { value: 0 };
  const material = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCloudTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 aShade;\nvarying vec2 vShade;\nvarying vec3 vCloudPos;\nvarying vec3 vCloudNormal;\nuniform float uCloudTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
// The deck breathes slowly.
transformed.y += sin(uCloudTime * 0.3 + position.x * 1.1 + position.z * 0.8) * 0.035 * aShade.y;
vShade = aShade;
vCloudPos = transformed;
vCloudNormal = normal;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vShade;\nvarying vec3 vCloudPos;\nvarying vec3 vCloudNormal;\nuniform float uCloudTime;\n${DIORAMA_GLSL_NOISE}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vCloudPos.xz + vec2(uCloudTime * 0.012, 0.0);
  vec3 n = normalize(vCloudNormal);
  // Fine cauliflower detail the mesh is too coarse to carry.
  float fine = dioFbm(p * 5.0);
  float crease = smoothstep(0.3, 0.85, vShade.x + (fine - 0.5) * 0.28);
  // Soft light from the sun side; clouds scatter, so shade is pale blue, never dark.
  float lit = clamp(0.55 + dot(n.xz, normalize(vec2(-0.93, 0.37))) * 0.75, 0.0, 1.0);
  float shade = clamp(crease * 0.65 + lit * 0.35, 0.0, 1.0);
  vec3 tone = mix(vec3(0.7, 0.76, 0.86), vec3(0.96, 0.97, 0.99), smoothstep(0.05, 0.9, shade));
  // Sunlit crowns go faintly warm against the blue shade.
  diffuseColor.rgb = mix(tone, vec3(1.0, 0.985, 0.95), smoothstep(0.75, 1.0, shade));
  // The edge frays into drifting mist.
  float wisp = dioFbm(p * 1.3 + 17.0) * 0.7 + dioFbm(p * 4.1) * 0.3;
  diffuseColor.a = smoothstep(0.0, 0.7, vShade.y - (1.0 - vShade.y) * wisp * 1.1) * 0.98;
}`
      );
  };
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 6;
  mesh.frustumCulled = false;
  return {
    mesh,
    tick: (seconds) => {
      time.value = seconds;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    }
  };
};
