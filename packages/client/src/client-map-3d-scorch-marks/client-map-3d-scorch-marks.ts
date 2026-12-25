import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, NormalBlending, Object3D, PlaneGeometry, ShaderMaterial } from "three";
import { LATTICE_HASH_GLSL } from "../client-map-3d-lattice-hash/client-map-3d-lattice-hash-glsl.js";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";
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
// 3x3 hole: a deep pit lit from one side, a raised rim and rays of thrown
// earth, with molten seams in its floor while fresh (2D twin: crater-2d.ts).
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
void main() {
  vUv = uv; vFade = aFade; vHeat = aHeat; vSeed = aSeed; vCrater = aCrater;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform float uTime;
varying vec2 vUv;
varying float vFade;
varying float vHeat;
varying float vSeed;
varying float vCrater;
${LATTICE_HASH_GLSL}
// Exact integer lattice hash, salted per burn by a whole-number offset (see client-map-3d-lattice-hash/).
float hash(vec2 p) { return latticeHash2(p + vec2(floor(vSeed * 97.0), 0.0)); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 crater(vec2 p, float angle) {
  float r = length(p) / (0.96 + 0.04 * sin(angle * 5.0 + vSeed * 6.28) + 0.08 * (noise(p * 3.0 + vSeed * 5.0) - 0.5));
  float grain = noise(p * 9.0 + vSeed * 13.0);
  // Rays of thrown earth past the rim, thinning out with distance.
  float rays = smoothstep(0.5, 0.8, noise(vec2(cos(angle), sin(angle)) * 5.0 + vSeed * 9.0)) * (1.0 - smoothstep(0.7, 1.0, r));
  float apron = 1.0 - smoothstep(0.62, 0.82, r);
  float alpha = max(apron, rays * 0.75);
  if (alpha <= 0.004) return vec4(0.0);
  // Linear-space colours: the colorspace pass lifts them.
  vec3 earth = mix(vec3(0.05, 0.034, 0.02), vec3(0.08, 0.055, 0.035), grain);
  vec3 rim = vec3(0.17, 0.12, 0.075) * (0.8 + 0.4 * grain);
  float pitEdge = 0.52;
  float inPit = 1.0 - smoothstep(pitEdge - 0.03, pitEdge + 0.01, r);
  // Pit walls: the side facing the light (+x, -z on the map) is lit, the other in shadow; the floor nearly black.
  float facing = dot(normalize(p + vec2(1e-4)), normalize(vec2(0.7, 0.7)));
  float wall = smoothstep(0.12, pitEdge, r);
  vec3 pit = mix(vec3(0.004, 0.003, 0.002), mix(vec3(0.015, 0.01, 0.006), vec3(0.1, 0.072, 0.048), facing * 0.5 + 0.5), wall);
  float rimBand = smoothstep(pitEdge - 0.01, pitEdge + 0.04, r) * (1.0 - smoothstep(pitEdge + 0.08, 0.72, r));
  vec3 color = mix(earth, rim, rimBand);
  color = mix(color, pit, inPit);
  // Molten seams across the floor while it is fresh.
  float seams = smoothstep(0.86, 0.97, 1.0 - abs(noise(p * 6.0 + vSeed * 3.0) * 2.0 - 1.0)) * (1.0 - smoothstep(0.1, pitEdge, r));
  color += vec3(1.0, 0.32, 0.05) * seams * vHeat * (0.7 + 0.3 * sin(uTime * 3.0 + vSeed * 17.0));
  return vec4(color, alpha * vFade);
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float angle = atan(p.y, p.x);
  if (vCrater > 0.5) {
    vec4 hole = crater(p, angle);
    if (hole.a <= 0.004) discard;
    gl_FragColor = hole;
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
