import { Mesh, MeshBasicMaterial, PlaneGeometry } from "three";
import { CLAIM_STRIPES_GLSL } from "../client-claim-stripes/client-claim-stripes.js";

// Frontier-claim fill, shown for every claim collectFrontierClaims finds --
// this client's own manually-dispatched claim and any of its muster flags'
// ADVANCE/MARCH auto-fired claims (see syncFrontierClaimPlates in
// client-map-3d-frontier-claim-plates.ts). The plate covers the tile and
// draws the frontier hatch's stripes in one at a time as the claim runs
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
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
varying vec2 vClaimUv;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
vClaimUv = vec2( ${inset} + ${span} * uv.x, ${inset} + ${span} * ( 1.0 - uv.y ) );`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
varying vec2 vClaimUv;
uniform float uClaimProgress;
uniform float uClaimReverse;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
vec2 claimUv = vClaimUv;
${CLAIM_STRIPES_GLSL}`);
  };
  material.customProgramCacheKey = () => "frontier-claim-stripes";
  return uniforms;
};

const createFrontierClaimPlate = (): Mesh => {
  const geometry = new PlaneGeometry(FRONTIER_CLAIM_PLATE_SIZE, FRONTIER_CLAIM_PLATE_SIZE);
  geometry.rotateX(-Math.PI * 0.5);
  const material = new MeshBasicMaterial({ toneMapped: false, color: "#ffffff", transparent: true, opacity: 1, depthTest: false, depthWrite: false });
  const plate = new Mesh(geometry, material);
  plate.userData.claimStripes = attachClaimStripes(material);
  plate.visible = false;
  plate.frustumCulled = false;
  return plate;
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
    plate.renderOrder = 7;
    return plate;
  });

export const disposeFrontierClaimPlatePool = (plates: readonly Mesh[]): void => {
  for (const plate of plates) {
    plate.geometry.dispose();
    (plate.material as MeshBasicMaterial).dispose();
  }
};
