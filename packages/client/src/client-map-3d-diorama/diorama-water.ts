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
      uShallow: { value: new Color("#7fe0d2") },
      uDeep: { value: new Color("#1f5f9a") },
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
      uniform vec3 uShallow; uniform vec3 uDeep; uniform vec3 uFoam;
      varying vec2 vWorld;
      ${DIORAMA_GLSL_NOISE}
      ${DIORAMA_GLSL_CLOUDS}
      void main() {
        vec2 uv = clamp((vWorld - uOrigin) / uSize, 0.002, 0.998);
        float ground = ${HEIGHT_TOP.toFixed(2)} - texture2D(uHeight, uv).r * ${HEIGHT_RANGE.toFixed(2)};
        float depth = -ground;
        if (depth < -0.012) discard;
        float deepness = smoothstep(0.08, 1.25, depth);
        vec3 col = mix(uShallow, uDeep, deepness);
        float swell = dioFbm(vWorld * 0.7 + vec2(uTime * 0.05, uTime * 0.03));
        col *= 0.88 + 0.24 * swell;
        float ripple = dioNoise(vWorld * vec2(7.0, 11.0) + vec2(uTime * 0.35, uTime * 0.2));
        col += smoothstep(0.7, 1.0, ripple) * 0.035;
        float net = dioNoise(vWorld * 3.2 + vec2(uTime * 0.12, -uTime * 0.08)) - dioNoise(vWorld * 3.4 - vec2(uTime * 0.1, uTime * 0.07) + 9.0);
        float caustic = pow(1.0 - min(1.0, abs(net) * 3.0), 5.0) * (1.0 - smoothstep(0.1, 0.8, depth));
        col += caustic * 0.16;
        col *= dioCloudShade(vWorld);
        float lap = 0.035 + 0.02 * sin(uTime * 0.9 + dioNoise(vWorld * 1.3) * 6.28);
        float foam = (1.0 - smoothstep(lap * 0.4, lap + 0.045, depth)) * (0.75 + 0.25 * dioNoise(vWorld * 9.0 + uTime * 0.2));
        // A second, broken line of surf rolls in behind the first.
        float roll = 0.16 + 0.05 * sin(uTime * 0.6 + dioNoise(vWorld * 0.9 + 4.0) * 6.28);
        float surf = (1.0 - smoothstep(0.0, 0.03, abs(depth - roll))) * smoothstep(0.45, 0.7, dioNoise(vWorld * vec2(2.2, 5.0) + uTime * 0.15));
        foam = max(foam, surf * 0.75);
        col = mix(col, uFoam, clamp(foam, 0.0, 1.0));
        float alpha = mix(0.5, 0.97, deepness);
        alpha = max(alpha, foam * 0.9) * smoothstep(-0.012, 0.004, depth);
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
