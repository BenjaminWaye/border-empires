// Unexplored land drawn with the game's own storm fog (owner, 2026-12-15):
// the dark etched storm cloud with its brass survey edge, as the live true-3D
// map draws it (client-map-3d-unexplored-storm), instead of the white cloud
// deck of the first Diorama pass. The look is the shipped layer's; this file
// tells it which slice tiles are unexplored, and gives it a body: the sheet
// is draped over the land it hides (diorama-storm-drape.ts) and lit by the
// scene's sun, so it reads as a mass lying on the board, not a flat mask.

import { BufferAttribute, BufferGeometry, type Color, DirectionalLight, Vector3, type Scene } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { createUnexploredStormLayer } from "../client-map-3d-unexplored-storm/client-map-3d-unexplored-storm.js";
import { smoothstep } from "./diorama-noise.js";
import { dioramaUnexploredDepth } from "./diorama-slice-map.js";
import { DIORAMA_STORM_LEVEL, dioramaStormSwell, dioramaTopAt } from "./diorama-storm-drape.js";

/** Tiles each way from the slice origin that the explored mask covers; past it the layer draws deep storm. */
const MASK_HALF = 62;
/** The draped part: fine enough to carry a mountain's shape. */
const FINE = { min: -12, max: 32, step: 0.25 } as const;
/** Flat storm out to the horizon round it. */
const FAR = { min: -64, max: 84, step: 4 } as const;

export type DioramaStorm = { readonly dispose: () => void };

const unwrap = (value: number, size: number): number => (value > size / 2 ? value - size : value);

/** Whether a slice tile is still unexplored. */
export const dioramaTileIsUnexplored = (tileX: number, tileZ: number): boolean => dioramaUnexploredDepth(tileX + 0.5, tileZ + 0.5) > 0;

const grid = (positions: number[], indices: number[], range: { min: number; max: number; step: number }, heightAt: (x: number, z: number) => number, skip?: (x: number, z: number) => boolean): void => {
  const count = Math.round((range.max - range.min) / range.step);
  const base = positions.length / 3;
  for (let j = 0; j <= count; j += 1) {
    for (let i = 0; i <= count; i += 1) {
      const x = range.min + i * range.step;
      const z = range.min + j * range.step;
      positions.push(x, heightAt(x, z), z);
    }
  }
  for (let j = 0; j < count; j += 1) {
    for (let i = 0; i < count; i += 1) {
      if (skip?.(range.min + (i + 0.5) * range.step, range.min + (j + 0.5) * range.step)) continue;
      const a = base + j * (count + 1) + i;
      const d = a + count + 1;
      indices.push(a, d, a + 1, a + 1, d, d + 1);
    }
  }
};

/** The storm sheet, draped: its swell fades out toward the edge of the fine part so it meets the flat part. */
const createDrapedSheet = (): BufferGeometry => {
  const positions: number[] = [];
  const indices: number[] = [];
  const fade = (x: number, z: number): number => smoothstep(0, 3, Math.min(x - FINE.min, FINE.max - x, z - FINE.min, FINE.max - z));
  grid(positions, indices, FINE, (x, z) => dioramaStormSwell(x, z) * fade(x, z));
  grid(positions, indices, FAR, () => 0, (x, z) => x > FINE.min && x < FINE.max && z > FINE.min && z < FINE.max);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.setAttribute("aDioShade", new BufferAttribute(new Float32Array(positions.length / 3), 1));
  geometry.computeVertexNormals();
  return geometry;
};

const FINE_COUNT = Math.round((FINE.max - FINE.min) / FINE.step);

/** Writes, per vertex of the draped part, how far the mountain (or a taller swell of fog) shades it from the sun. */
const shadeSheet = (sheet: BufferGeometry, toSun: Vector3): void => {
  const side = FINE_COUNT + 1;
  const position = sheet.getAttribute("position");
  const shade = sheet.getAttribute("aDioShade");
  const occluder = new Float32Array(side * side);
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const x = FINE.min + i * FINE.step;
      const z = FINE.min + j * FINE.step;
      const fog = dioramaUnexploredDepth(x, z) > 0 ? DIORAMA_STORM_LEVEL + position.getY(j * side + i) : -1;
      occluder[j * side + i] = Math.max(fog, dioramaTopAt(x, z));
    }
  }
  const occluderAt = (gx: number, gz: number): number => {
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gz);
    if (i0 < 0 || j0 < 0 || i0 >= side - 1 || j0 >= side - 1) return -1;
    const fx = gx - i0;
    const fz = gz - j0;
    const a = occluder[j0 * side + i0] ?? 0;
    const b = occluder[j0 * side + i0 + 1] ?? 0;
    const c = occluder[(j0 + 1) * side + i0] ?? 0;
    const d = occluder[(j0 + 1) * side + i0 + 1] ?? 0;
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  };
  const flat = Math.hypot(toSun.x, toSun.z) || 1;
  const stepX = (toSun.x / flat) * 0.5;
  const stepZ = (toSun.z / flat) * 0.5;
  const rise = (toSun.y / flat) * 0.5 * FINE.step;
  const raw = new Float32Array(side * side);
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const index = j * side + i;
      const y = DIORAMA_STORM_LEVEL + position.getY(index) + 0.08;
      let dark = 0;
      for (let k = 2; k <= 64 && dark < 1; k += 1) {
        const height = occluderAt(i + stepX * k, j + stepZ * k);
        if (height < 0) break;
        dark = Math.max(dark, Math.min(1, (height - (y + rise * k)) / 0.6));
      }
      raw[index] = dark;
    }
  }
  // A wide soft edge: the fog is a loose mass, so a crisp shadow would look cut out.
  const BLUR = 3;
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      let sum = 0;
      let count = 0;
      for (let dj = -BLUR; dj <= BLUR; dj += 1) {
        for (let di = -BLUR; di <= BLUR; di += 1) {
          const ci = i + di;
          const cj = j + dj;
          if (ci < 0 || cj < 0 || ci >= side || cj >= side) continue;
          sum += raw[cj * side + ci] ?? 0;
          count += 1;
        }
      }
      shade.setX(j * side + i, sum / count);
    }
  }
  shade.needsUpdate = true;
};

export const createDioramaStorm = (scene: Scene): DioramaStorm => {
  const layer = createUnexploredStormLayer(scene);
  // Slice tile (x, z) spans scene [x, x + 1] x [z, z + 1], as a game tile does round a window centred on (0, 0).
  layer.rebuild({ camX: 0, camY: 0, halfW: MASK_HALF, halfH: MASK_HALF }, (wx, wy) =>
    dioramaTileIsUnexplored(unwrap(wx, WORLD_WIDTH), unwrap(wy, WORLD_HEIGHT)) ? "unexplored" : "visible"
  );
  const flat = layer.mesh.geometry;
  const sheet = createDrapedSheet();
  layer.mesh.geometry = sheet;
  // The shipped shader is unlit; a draped sheet needs light to show its
  // shape. Appended here, for the slice only: the cloud colour (not the brass
  // edge) is shaded by the scene's sun.
  const sunDirection = new Vector3(-0.7, 0.6, 0.3).normalize();
  const material = layer.material;
  // Trial (owner, 2026-12-15, after the independent review): charcoal cloud instead of the game's
  // brass-brown, so the mass reads as unformed against the warm land. The brass edge and
  // lantern glow keep the game's colours.
  (material.uniforms.uDark?.value as Color).set("#1b1b1d");
  (material.uniforms.uMid?.value as Color).set("#2b2b2e");
  (material.uniforms.uLight?.value as Color).set("#4b4b50");
  (material.uniforms.uInk?.value as Color).set("#0d0d0f");
  material.uniforms.uDioSun = { value: sunDirection };
  material.vertexShader = material.vertexShader
    .replace("varying vec2 vSceneXZ;", "varying vec2 vSceneXZ;\nattribute float aDioShade;\nvarying vec3 vDioStormN;\nvarying float vDioStormH;\nvarying float vDioStormShade;")
    .replace("vSceneXZ = wp.xz;", "vSceneXZ = wp.xz;\n  vDioStormN = normal;\n  vDioStormH = position.y;\n  vDioStormShade = aDioShade;");
  material.fragmentShader = material.fragmentShader
    .replace("varying vec2 vSceneXZ;", "varying vec2 vSceneXZ;\nvarying vec3 vDioStormN;\nvarying float vDioStormH;\nvarying float vDioStormShade;\nuniform vec3 uDioSun;")
    .replace(
      "float bright = smoothstep(0.62, 0.85, body) * (1.0 - density);",
      "float dioLit = dot(normalize(vDioStormN), uDioSun);\n  storm *= mix(0.4, 2.0, smoothstep(0.05, 0.92, dioLit));\n  storm = mix(storm, uLight * 1.5, smoothstep(0.08, 0.7, vDioStormH) * 0.45);\n  storm *= 1.0 - 0.38 * vDioStormShade;\n  float bright = smoothstep(0.62, 0.85, body) * (1.0 - density);"
    );
  material.needsUpdate = true;
  const tickStorm = layer.mesh.onBeforeRender;
  let sun: DirectionalLight | undefined;
  let shaded = false;
  layer.mesh.onBeforeRender = (renderer, renderScene, camera, geometry, renderMaterial, group) => {
    tickStorm.call(layer.mesh, renderer, renderScene, camera, geometry, renderMaterial, group);
    if (!sun) renderScene.traverse((object) => { if (!sun && object instanceof DirectionalLight) sun = object; });
    if (!sun) return;
    sunDirection.copy(sun.position).sub(sun.target.position).normalize();
    if (!shaded) {
      shaded = true;
      shadeSheet(sheet, sunDirection);
    }
  };

  return {
    dispose: () => {
      layer.mesh.geometry = flat;
      sheet.dispose();
      layer.dispose();
    }
  };
};
