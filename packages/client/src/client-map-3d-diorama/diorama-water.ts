// Diorama slice sea: translucent turquoise shallows that show the sand bed,
// deepening to opaque blue, with a soft foam line where water meets the beach.
// Depth comes from a baked height texture of the same surface the terrain uses.

import { Color, DataTexture, LinearFilter, Mesh, PlaneGeometry, RedFormat, ShaderMaterial, UnsignedByteType } from "three";
import { DIORAMA_GLSL_CLOUDS, type DioramaCloudUniforms } from "./diorama-clouds.js";
import { DIORAMA_GLSL_NOISE } from "./diorama-glsl-noise.js";
import { DIORAMA_SEA_LEVEL, dioramaHeightAt } from "./diorama-height.js";
import type { DioramaBounds } from "./diorama-terrain.js";

export type DioramaWater = { readonly mesh: Mesh; readonly tick: (seconds: number) => void; readonly dispose: () => void };

const HEIGHT_TOP = 0.3;
const HEIGHT_RANGE = 2.0;
const SAMPLES_PER_TILE = 6;

const bakeHeightTexture = (bounds: DioramaBounds): DataTexture => {
  const width = Math.round((bounds.maxX - bounds.minX) * SAMPLES_PER_TILE);
  const height = Math.round((bounds.maxZ - bounds.minZ) * SAMPLES_PER_TILE);
  const data = new Uint8Array(width * height);
  for (let r = 0; r < height; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const h = dioramaHeightAt(bounds.minX + (c + 0.5) / SAMPLES_PER_TILE, bounds.minZ + (r + 0.5) / SAMPLES_PER_TILE);
      data[r * width + c] = Math.round(Math.max(0, Math.min(1, (HEIGHT_TOP - h) / HEIGHT_RANGE)) * 255);
    }
  }
  const texture = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
};

/** `bounds` is where depth is baked; `extent` is how far the sheet reaches (the
 *  baked edge repeats outward, so far sea stays deep and far land stays dry). */
export const createDioramaWater = (bounds: DioramaBounds, clouds: DioramaCloudUniforms, extent: DioramaBounds = bounds): DioramaWater => {
  const heightTexture = bakeHeightTexture(bounds);
  const sizeX = bounds.maxX - bounds.minX;
  const sizeZ = bounds.maxZ - bounds.minZ;
  const extentX = extent.maxX - extent.minX;
  const extentZ = extent.maxZ - extent.minZ;
  const geometry = new PlaneGeometry(extentX, extentZ, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(extent.minX + extentX / 2, DIORAMA_SEA_LEVEL, extent.minZ + extentZ / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      ...clouds,
      uHeight: { value: heightTexture },
      uOrigin: { value: [bounds.minX, bounds.minZ] },
      uSize: { value: [sizeX, sizeZ] },
      uTime: { value: 0 },
      uShallow: { value: new Color("#6fdccf") },
      uShelf: { value: new Color("#2fb7bd") },
      uDeep: { value: new Color("#1f4e7a") },
      uFoam: { value: new Color("#f4fbf8") }
    },
    vertexShader: /* glsl */ `
      varying vec2 vWorld;
      void main() {
        vWorld = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uHeight;
      uniform vec2 uOrigin; uniform vec2 uSize; uniform float uTime;
      uniform vec3 uShallow; uniform vec3 uShelf; uniform vec3 uDeep; uniform vec3 uFoam;
      varying vec2 vWorld;
      ${DIORAMA_GLSL_NOISE}
      ${DIORAMA_GLSL_CLOUDS}
      void main() {
        vec2 uv = clamp((vWorld - uOrigin) / uSize, 0.002, 0.998);
        float ground = ${HEIGHT_TOP.toFixed(2)} - texture2D(uHeight, uv).r * ${HEIGHT_RANGE.toFixed(2)};
        float depth = -ground;
        if (depth < -0.012) discard;
        // Pale aqua over the sand, a broad turquoise shelf, then the drop to deep blue.
        float deepness = smoothstep(0.3, 1.5, depth);
        vec3 col = mix(uShallow, uShelf, smoothstep(0.0, 0.28, depth));
        col = mix(col, uDeep, deepness);
        float swell = dioFbm(vWorld * 0.7 + vec2(uTime * 0.05, uTime * 0.03));
        col *= 0.8 + 0.4 * swell;
        // Open water is mottled with lighter streaks of wind-driven wave.
        float chop = dioFbm(vWorld * vec2(1.6, 3.4) + vec2(uTime * 0.08, uTime * 0.05) + 20.0);
        col += vec3(0.015, 0.035, 0.05) * smoothstep(0.35, 0.8, chop) * deepness * 0.5;
        // Long soft streaks of wave running with the wind.
        float streak = dioNoise(vWorld * vec2(0.9, 7.0) + vec2(uTime * 0.12, uTime * 0.03) + 60.0) * (0.5 + 0.5 * chop);
        col += vec3(0.03, 0.055, 0.07) * smoothstep(0.45, 0.8, streak) * smoothstep(0.3, 0.9, deepness) * 0.3;
        // The open sea is not one blue: broad lighter reaches drift across it,
        // and the sun glitters on the chop.
        col = mix(col, col * vec3(0.82, 1.08, 1.16) * 1.12, smoothstep(0.42, 0.75, dioFbm(vWorld * 0.17 + uTime * 0.012 + 33.0)) * deepness * 0.4);
        float glint = dioNoise(vWorld * vec2(3.0, 13.0) + vec2(uTime * 0.3, -uTime * 0.2)) * dioNoise(vWorld * vec2(2.2, 8.0) - vec2(uTime * 0.25, uTime * 0.15) + 3.0);
        col += vec3(0.06, 0.085, 0.09) * smoothstep(0.5, 0.85, glint) * (0.25 + 0.2 * deepness);
        // Slow broad swell over the open sea in place of hard streaks.
        col *= 1.0 + 0.1 * deepness * (dioFbm(vWorld * 0.35 + vec2(uTime * 0.03, uTime * 0.02) + 71.0) - 0.5) * 2.0;
        // Soft dappled light over the shelf.
        vec2 cp = vWorld + (vec2(dioNoise(vWorld * 1.1 + uTime * 0.05), dioNoise(vWorld * 1.1 + 7.0 - uTime * 0.04)) - 0.5) * 0.5;
        float net = dioNoise(cp * 3.4 + vec2(uTime * 0.1, -uTime * 0.07)) - dioNoise(cp * 3.8 - vec2(uTime * 0.08, uTime * 0.06) + 9.0);
        float caustic = pow(1.0 - min(1.0, abs(net) * 2.2), 3.0) * (1.0 - deepness) * smoothstep(0.03, 0.2, depth);
        col += caustic * vec3(0.1, 0.14, 0.12);
        // At the waterline the water thins to a pale sandy aqua, so sea and
        // beach meet in a soft gradient, not a hard edge.
        col = mix(vec3(0.83, 0.9, 0.78), col, smoothstep(0.0, 0.11, depth));
        // Open water held to about the land's saturation, so the sea does not outshout the board.
        col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, 1.0 - 0.34 * deepness);
        col *= dioCloudShade(vWorld);
        // Waves roll in along the shape of the coast: each front is a sharp
        // white edge with a lacy tail that thins as it runs up the beach.
        float lace = dioFbm(vWorld * 5.0 + vec2(uTime * 0.2, 0.0));
        float wobble = dioNoise(vWorld * 0.6 + 4.0) * 2.2 + dioNoise(vWorld * 2.3) * 0.5;
        float phase = fract(depth * 3.6 + uTime * 0.11 + wobble);
        float front = smoothstep(0.0, 0.05, phase) * (1.0 - smoothstep(0.05, 0.26, phase));
        float reachIn = (1.0 - smoothstep(0.08, 0.4, depth)) * smoothstep(0.0, 0.03, depth);
        float roller = front * reachIn * smoothstep(0.32, 0.62, lace + front * 0.35);
        // The swash at the waterline: solid white at its lip, lace behind.
        float lap = 0.03 + 0.02 * sin(uTime * 0.9 + dioNoise(vWorld * 1.3) * 6.28);
        float lip = (1.0 - smoothstep(lap * 0.4, lap + 0.012, depth)) * smoothstep(-0.004, 0.006, depth);
        float swash = (1.0 - smoothstep(lap, lap + 0.1, depth)) * smoothstep(0.42, 0.66, lace);
        float foam = clamp(max(lip * 0.9, max(swash * 0.6, roller * 0.5)), 0.0, 1.0);
        col = mix(col, uFoam, foam);
        // Clear only in a hair-thin film at the very edge, opaque beyond it:
        // the sand bed must not show through the shallows.
        float alpha = mix(0.0, 0.98, smoothstep(-0.006, 0.07, depth));
        alpha = max(alpha, foam * 0.95);
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = "diorama-water";
  mesh.renderOrder = 2;
  return {
    mesh,
    tick: (seconds) => {
      const time = material.uniforms.uTime;
      if (time) time.value = seconds;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
      heightTexture.dispose();
    }
  };
};
