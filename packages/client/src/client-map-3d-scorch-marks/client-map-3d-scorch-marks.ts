import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, NormalBlending, Object3D, PlaneGeometry, ShaderMaterial } from "three";
import { LATTICE_HASH_GLSL } from "../client-map-3d-lattice-hash/client-map-3d-lattice-hash-glsl.js";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";
import { CRATER_GLSL } from "./crater-glsl.js";
import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash, scorchMarkStrength } from "../client-scorch-marks/client-scorch-marks.js";

// Burnt ground left by bombardments and Siege Engine strikes, drawn as flat
// decals lying on their tiles (client-scorch-marks.ts owns the data). Rebuilt
// from tile coordinates every frame like the survey-sweep pings, so it is not
// a one-shot anchored effect: `place` maps a tile to the caller's local
// space. Each burn gets its own procedural shape (seed), turn and size from a
// hash of its tile, glows with embers for its first minutes, and weathers
// away over its last hours (scorchMarkStrength). One draw call for all.
// A Worldbreaker Shot's "crater" mark is drawn by the same decals as a whole
// 3x3 hole with real depth (crater-glsl.ts; 2D twin: crater-2d.ts).
// Craters go last so the burns round their rims never paint over the pit.

export const MAX_SCORCH_DECALS = 1024;
/** Burns glow with embers this long after they land. */
export const SCORCH_EMBER_MS = 4 * 60_000;
/** A crater's decal width in tiles: the 3x3 blast, its rim and the earth thrown past it. */
export const CRATER_DECAL_TILES = 5.2;
const DECAL_LIFT = 0.006;
/** A crater's floor glows molten this long. */
const CRATER_MOLTEN_MS = 20 * 60_000;

const VERTEX = /* glsl */ `
attribute float aFade;
attribute float aHeat;
attribute float aSeed;
attribute float aCrater;
varying vec2 vUv;
varying float vFade;
varying float vHeat;
varying float vSeed;
varying float vCrater;
varying vec2 vGround;
varying vec3 vToEye;
void main() {
  vUv = uv; vFade = aFade; vHeat = aHeat; vSeed = aSeed; vCrater = aCrater;
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  // Offset from the decal's centre in half-widths: x east, y south.
  vGround = (mat3(instanceMatrix) * position).xz * 2.0 / length(instanceMatrix[1].xyz);
  vToEye = (cameraPosition - world.xyz).xzy;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vFade;
varying float vHeat;
varying float vSeed;
varying float vCrater;
varying vec2 vGround;
varying vec3 vToEye;
${LATTICE_HASH_GLSL}
// Exact integer lattice hash, salted per burn by a whole-number offset (see client-map-3d-lattice-hash/).
float hash(vec2 p) { return latticeHash2(p + vec2(floor(vSeed * 97.0), 0.0)); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
${CRATER_GLSL}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float angle = atan(p.y, p.x);
  if (vCrater > 0.5) {
    // Map-aligned, not turned with the decal, so every crater is lit from the same side.
    vec4 hole = crater(vGround, normalize(vToEye), vHeat);
    if (hole.a <= 0.004) discard;
    gl_FragColor = vec4(hole.rgb, hole.a * vFade);
    #include <colorspace_fragment>
    return;
  }
  // Ragged outline: the radius wobbles with angle (periodic, so no seam) plus 2D noise, with a few splatter streaks.
  float edge = 0.82 + 0.08 * sin(angle * 3.0 + vSeed * 6.28) + 0.05 * sin(angle * 7.0 - vSeed * 11.0) + 0.16 * (noise(p * 2.6 + vSeed * 7.0) - 0.5);
  float r = length(p) / edge;
  float grain = noise(p * 7.0 + vSeed * 13.0);
  float body = 1.0 - smoothstep(0.62, 1.0, r + (grain - 0.5) * 0.22);
  float streaks = smoothstep(0.66, 0.9, noise(vec2(cos(angle), sin(angle)) * 3.5 + vSeed * 3.0)) * (1.0 - smoothstep(0.95, 1.25, length(p)));
  float alpha = max(body, streaks * 0.6) * vFade;
  if (alpha <= 0.004) discard;
  // Charcoal core fading to scorched brown at the rim.
  // Linear-space values: the colorspace pass below lifts them, so they sit near black.
  vec3 char = mix(vec3(0.006, 0.005, 0.004), vec3(0.07, 0.035, 0.016), smoothstep(0.3, 1.0, r) * 0.85 + grain * 0.15);
  // Fresh burns: ember flecks that flicker and cool.
  float flecks = smoothstep(0.7, 0.95, noise(p * 11.0 + vSeed * 5.0 + vec2(0.0, uTime * 0.35))) * (1.0 - smoothstep(0.2, 0.85, r));
  vec3 color = char + vec3(1.0, 0.38, 0.08) * flecks * vHeat * (0.75 + 0.25 * sin(uTime * 5.0 + vSeed * 20.0));
  gl_FragColor = vec4(color, alpha * 0.9);
  #include <colorspace_fragment>
}
`;

export type ScorchMarkPlacement = { readonly sceneX: number; readonly sceneZ: number; readonly surfaceY: number };

export type ScorchMarkLayer3D = {
  readonly group: Group;
  /** Redraws every mark `place` can put in view (it returns undefined for tiles to skip). */
  readonly sync: (marks: Iterable<ScorchMark>, nowMs: number, place: (x: number, y: number) => ScorchMarkPlacement | undefined) => void;
  readonly liveCount: () => number;
  readonly dispose: () => void;
};

export const createScorchMarkLayer3D = (parent: Object3D): ScorchMarkLayer3D => {
  const group = new Group();
  group.name = "scorch-marks";
  parent.add(group);
  const geometry = new PlaneGeometry(1, 1);
  geometry.rotateX(-Math.PI / 2);
  const fade = new InstancedBufferAttribute(new Float32Array(MAX_SCORCH_DECALS), 1).setUsage(DynamicDrawUsage);
  const heat = new InstancedBufferAttribute(new Float32Array(MAX_SCORCH_DECALS), 1).setUsage(DynamicDrawUsage);
  const seed = new InstancedBufferAttribute(new Float32Array(MAX_SCORCH_DECALS), 1).setUsage(DynamicDrawUsage);
  const craterFlag = new InstancedBufferAttribute(new Float32Array(MAX_SCORCH_DECALS), 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute("aFade", fade);
  geometry.setAttribute("aHeat", heat);
  geometry.setAttribute("aSeed", seed);
  geometry.setAttribute("aCrater", craterFlag);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  const mesh = new InstancedMesh(geometry, material, MAX_SCORCH_DECALS);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = RENDER_ORDER.scorchMarks;
  mesh.count = 0;
  group.add(mesh);
  const matrix = new Matrix4();
  let lastCount = 0;

  const sync: ScorchMarkLayer3D["sync"] = (marks, nowMs, place) => {
    material.uniforms.uTime!.value = (nowMs % 3_600_000) / 1000;
    let count = 0;
    const place1 = (mark: ScorchMark, limit: number): void => {
      if (count >= limit) return;
      const strength = scorchMarkStrength(mark, nowMs);
      if (strength <= 0) return;
      const at = place(mark.x, mark.y);
      if (!at) return;
      const isCrater = mark.source === "crater";
      const size = isCrater ? CRATER_DECAL_TILES : (mark.source === "siege_engine" ? 1.25 : 0.85) + scorchMarkHash(mark.x, mark.y, 1) * 0.25;
      const yaw = scorchMarkHash(mark.x, mark.y, 2) * Math.PI * 2;
      const cos = Math.cos(yaw) * size;
      const sin = Math.sin(yaw) * size;
      // Uniform-scaled yaw rotation about +y, translated onto the tile.
      matrix.set(cos, 0, sin, at.sceneX, 0, size, 0, at.surfaceY + DECAL_LIFT * (isCrater ? 2 : 1), -sin, 0, cos, at.sceneZ, 0, 0, 0, 1);
      mesh.setMatrixAt(count, matrix);
      fade.setX(count, strength);
      heat.setX(count, Math.max(0, 1 - (nowMs - mark.occurredAt) / (isCrater ? CRATER_MOLTEN_MS : SCORCH_EMBER_MS)));
      seed.setX(count, scorchMarkHash(mark.x, mark.y, 3));
      craterFlag.setX(count, isCrater ? 1 : 0);
      count += 1;
    };
    // Craters go last (drawn over the burns) with their slots held back, so a
    // map full of burnt ground can never crowd a Worldbreaker crater out.
    const all = [...marks];
    const craters = all.filter((mark) => mark.source === "crater");
    const burnLimit = MAX_SCORCH_DECALS - Math.min(craters.length, MAX_SCORCH_DECALS);
    for (const mark of all) if (mark.source !== "crater") place1(mark, burnLimit);
    for (const mark of craters) place1(mark, MAX_SCORCH_DECALS);
    mesh.count = count;
    if (count === 0 && lastCount === 0) return;
    lastCount = count;
    mesh.instanceMatrix.needsUpdate = true;
    fade.needsUpdate = true;
    heat.needsUpdate = true;
    seed.needsUpdate = true;
    craterFlag.needsUpdate = true;
  };

  return {
    group,
    sync,
    liveCount: () => mesh.count,
    dispose: () => {
      parent.remove(group);
      geometry.dispose();
      material.dispose();
    }
  };
};
