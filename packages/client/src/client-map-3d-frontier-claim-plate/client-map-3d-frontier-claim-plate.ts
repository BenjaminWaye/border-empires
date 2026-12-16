import { Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { CLAIM_STRIPES_GLSL, claimStripesGlslHelpers } from "../client-claim-stripes/client-claim-stripes.js";
import { RENDER_ORDER } from "../client-map-3d-render-order.js";
import { frontierHatchOrigin, frontierHatchPixelRatio } from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";

// Frontier-claim fill, shown for every claim collectFrontierClaims finds --
// this client's own manually-dispatched claim and any of its muster flags'
// ADVANCE/MARCH auto-fired claims (see syncFrontierClaimPlates in
// client-map-3d-frontier-claim-plates.ts). The plate covers the tile and
// draws the frontier hatch's dashes in one stripe at a time as the claim runs
// (client-claim-stripes.ts), so the tile ends up looking like the frontier it
// becomes. A pool rather than a single mesh: any number of muster flags can
// be claiming concurrently, on top of this client's own manual claim.
export const FRONTIER_CLAIM_PLATE_SIZE = 0.94;

export type ClaimPlateUniforms = {
  readonly uClaimProgress: { value: number };
  readonly uClaimReverse: { value: number };
};

/** The stripe uniforms a plate from this pool carries; set them each frame. */
export const claimPlateUniforms = (plate: Mesh): ClaimPlateUniforms | undefined =>
  plate.userData.claimStripes as ClaimPlateUniforms | undefined;

const attachClaimStripes = (material: MeshBasicMaterial): ClaimPlateUniforms => {
  const uniforms: ClaimPlateUniforms = { uClaimProgress: { value: 0 }, uClaimReverse: { value: 0 } };
  // The plate's uv runs 0..1 over its FRONTIER_CLAIM_PLATE_SIZE square; uv.y
  // points north once the plane is laid flat, and tile-local v points south.
  const inset = ((1 - FRONTIER_CLAIM_PLATE_SIZE) / 2).toFixed(4);
  const span = FRONTIER_CLAIM_PLATE_SIZE.toFixed(4);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uFrontierHatchPixelRatio: frontierHatchPixelRatio, uFrontierHatchOrigin: frontierHatchOrigin });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
varying vec2 vClaimUv;
varying vec2 vClaimPos;
uniform vec2 uFrontierHatchOrigin;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vClaimUv = vec2( ${inset} + ${span} * uv.x, ${inset} + ${span} * ( 1.0 - uv.y ) );
vClaimPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xz + uFrontierHatchOrigin;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 vClaimUv;
varying vec2 vClaimPos;
uniform float uClaimProgress;
uniform float uClaimReverse;
${claimStripesGlslHelpers()}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
vec2 claimUv = vClaimUv;
vec2 claimPos = vClaimPos;
${CLAIM_STRIPES_GLSL}`);
  };
  material.customProgramCacheKey = () => "frontier-claim-dashes";
  return uniforms;
};

const createFrontierClaimPlate = (): Mesh => {
  const geometry = new PlaneGeometry(FRONTIER_CLAIM_PLATE_SIZE, FRONTIER_CLAIM_PLATE_SIZE);
  geometry.rotateX(-Math.PI * 0.5);
  // Depth-tested once draped (drapeClaimPlate), so whatever stands on the
  // tile -- a slipway, trees, units -- stays in front of the plate.
  const material = new MeshBasicMaterial({ toneMapped: false, color: "#ffffff", transparent: true, opacity: 1, depthTest: true, depthWrite: false });
  const plate = new Mesh(geometry, material);
  plate.userData.claimStripes = attachClaimStripes(material);
  plate.visible = false;
  plate.frustumCulled = false;
  return plate;
};

/**
 * Lays the plate on the ground under it. With `groundAt` (the rendered ground
 * height at a point offset from the plate's centre, in scene units) each
 * vertex follows that surface, relative to `baseY` (the plate's own position Y
 * minus its rise), and the plate is depth-tested, so the ground can't poke
 * through it and anything standing on the tile draws in front.
 * The plate's PlaneGeometry splits along the same diagonal as the
 * heightfield's quads, so each of its triangles lies inside one ground
 * triangle and the plate runs exactly parallel to the ground.
 * Without `groundAt` (a hill tile, where the dome mesh is not the
 * heightfield) the plate stays flat and draws over the dome, as before.
 */
export const drapeClaimPlate = (plate: Mesh, groundAt: ((dx: number, dz: number) => number) | undefined, baseY: number): void => {
  const position = plate.geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, groundAt ? groundAt(position.getX(i), position.getZ(i)) - baseY : 0);
  }
  position.needsUpdate = true;
  // Three sorts transparent meshes by this sphere's centre.
  plate.geometry.computeBoundingSphere();
  (plate.material as MeshBasicMaterial).depthTest = groundAt !== undefined;
};

// Generous headroom above what's actually likely to be claiming
// simultaneously (this client's own claim plus its muster flags' cap --
// see MARCH_TARGET_CAP's matching comment) -- a claim beyond this cap
// simply renders no plate rather than this ever being load-bearing for
// correctness.
export const FRONTIER_CLAIM_PLATE_CAP = 12;

export const createFrontierClaimPlatePool = (): Mesh[] =>
  Array.from({ length: FRONTIER_CLAIM_PLATE_CAP }, () => {
    const plate = createFrontierClaimPlate();
    plate.renderOrder = RENDER_ORDER.frontierClaimPlate;
    return plate;
  });

export const disposeFrontierClaimPlatePool = (plates: readonly Mesh[]): void => {
  for (const plate of plates) {
    plate.geometry.dispose();
    (plate.material as MeshBasicMaterial).dispose();
  }
};
