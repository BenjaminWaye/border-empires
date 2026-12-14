import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { Mesh, MeshBasicMaterial } from "three";
import { HEIGHTFIELD_HILLS_ELEVATION_BONUS, type Heightfield } from "./client-map-3d-heightfield/client-map-3d-heightfield.js";
import { hillBumpsWithCorridorAt, hillNeighborFlagsAt, hillShapeHeight } from "./client-map-3d-hill-shape.js";
import { toroidDelta } from "./client-map-3d-pointer-pick.js";
import type { ClientState } from "./client-state/client-state.js";
import { collectFrontierClaims, type FrontierClaim } from "./client-frontier-claim-collect/client-frontier-claim-collect.js";
import { expandCrewPlateProgress } from "./client-expand-crew/client-expand-crew.js";
import { claimStripesReversed } from "./client-claim-stripes/client-claim-stripes.js";
import { claimPlateUniforms, drapeClaimPlate } from "./client-map-3d-frontier-claim-plate/client-map-3d-frontier-claim-plate.js";
import { OWNERSHIP_RISE_ABOVE_HEIGHTFIELD } from "./client-map-3d-ownership-shore.js";
import { heightfieldSurfaceY } from "./client-map-3d-rivers/client-map-3d-rivers-channel.js";

// Moved to client-frontier-claim-collect.ts (shared with the 2D crew); re-exported for existing callers.
export { activeFrontierAttackClaimTargetKeys } from "./client-frontier-claim-collect/client-frontier-claim-collect.js";

const TILE_CENTER_OFFSET = 0.5;

// One claim as placed in the scene, handed on to the expand crew layer
// (client-map-3d-expand-crew/): the target tile's top-left corner in scene
// coordinates, its surface height, and the surface height of the tile the
// crew walks out of.
export type PlacedFrontierClaim = {
  readonly claim: FrontierClaim;
  readonly sceneX: number;
  readonly sceneZ: number;
  readonly surfaceY: number;
  readonly fromSurfaceY: number;
};

// Drives the frontier-claim plate pool from every claim
// collectFrontierClaims finds (see there for which claims count). Each plate
// draws the frontier stripes in one at a time from the side the claim comes
// from (client-claim-stripes.ts); with an expand crew they start once the
// soldiers have walked in (client-expand-crew.ts), without one (an enemy's
// claim on this player's frontier) over the whole claim. `animate` is the
// unit motion gate's verdict: with motion off the crew stands where it would
// have arrived, on the same clock.
export function syncFrontierClaimPlates(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  heightfield: Heightfield,
  plates: readonly Mesh[],
  originX: number,
  originY: number,
  markerRise: number,
  wrapX: (x: number) => number,
  wrapY: (y: number) => number,
  // Must already exclude MOUNTAIN-kind tiles -- hills.ts's own dome mesh
  // never renders one even when the raw hills flag is set (see its
  // top-of-loop skip and isHillNeighbor), so a bare isHillsTile predicate
  // here would bump-raise a claim plate over a mountain with no dome at all.
  isHillsAt: (x: number, y: number) => boolean,
  animate = true,
  // One clock for the plates and the crew layer that reads `placed`.
  nowEpochMs: number = Date.now()
): PlacedFrontierClaim[] {
  const claims = collectFrontierClaims(state, keyFor, nowEpochMs);
  const placed: PlacedFrontierClaim[] = [];

  // The rendered heightfield surface at an offset from a tile's centre.
  const groundAt = (x: number, y: number) => (dx: number, dz: number): number =>
    heightfieldSurfaceY(toroidDelta(originX, x, WORLD_WIDTH) + TILE_CENTER_OFFSET + dx, toroidDelta(originY, y, WORLD_HEIGHT) + TILE_CENTER_OFFSET + dz, originX, originY, heightfield.cornerYAt);
  const tileSurfaceY = (x: number, y: number): number => {
    // Off a hill the plate is draped (drapeClaimPlate), so the crew stands
    // on the ground at the tile's centre, which is where the plate is too.
    if (!isHillsAt(x, y)) return groundAt(x, y)(0, 0);
    const wxNext = wrapX(x + 1);
    const wyNext = wrapY(y + 1);
    const groundY = (heightfield.cornerYAt(x, y) + heightfield.cornerYAt(wxNext, y) + heightfield.cornerYAt(x, wyNext) + heightfield.cornerYAt(wxNext, wyNext)) / 4;
    const bumps = hillBumpsWithCorridorAt(x, y, hillNeighborFlagsAt(x, y, isHillsAt, wrapX, wrapY));
    return groundY + HEIGHTFIELD_HILLS_ELEVATION_BONUS * hillShapeHeight(0, 0, bumps, x, y);
  };

  let i = 0;
  for (const claim of claims) {
    const plate = plates[i];
    if (!plate) break;
    i += 1;
    const material = plate.material as MeshBasicMaterial;
    material.color.set(claim.color);
    const dxw = toroidDelta(originX, claim.targetX, WORLD_WIDTH);
    const dyw = toroidDelta(originY, claim.targetY, WORLD_HEIGHT);
    const surfaceY = tileSurfaceY(claim.targetX, claim.targetY);
    // The plate covers the tile; its stripes draw in as the claim runs
    // (client-claim-stripes.ts). With a crew they wait for it to walk in.
    plate.scale.set(1, 1, 1);
    // Draped over the ground and depth-tested off a hill, so a slipway or tree
    // on the tile stands in front of it (it used to paint over them). The
    // draped plate rises with the ownership tint, clear of the ground it now
    // depth-tests against.
    const onHill = isHillsAt(claim.targetX, claim.targetY);
    const rise = onHill ? markerRise : Math.max(markerRise, OWNERSHIP_RISE_ABOVE_HEIGHTFIELD);
    plate.position.set(dxw + TILE_CENTER_OFFSET, surfaceY + rise, dyw + TILE_CENTER_OFFSET);
    drapeClaimPlate(plate, onHill ? undefined : groundAt(claim.targetX, claim.targetY), surfaceY);
    const uniforms = claimPlateUniforms(plate);
    if (uniforms) {
      uniforms.uClaimProgress.value = claim.crew > 0
        ? expandCrewPlateProgress(claim, nowEpochMs)
        : Math.max(0, Math.min(1, (nowEpochMs - claim.startAt) / Math.max(1, claim.resolvesAt - claim.startAt)));
      uniforms.uClaimReverse.value = claimStripesReversed(claim.fromStep) ? 1 : 0;
    }
    if (claim.crew > 0) {
      const from = claim.fromStep;
      const fromSurfaceY = from ? tileSurfaceY(wrapX(claim.targetX + from.dx), wrapY(claim.targetY + from.dy)) : surfaceY;
      placed.push({ claim, sceneX: dxw, sceneZ: dyw, surfaceY, fromSurfaceY });
    }
    plate.visible = true;
  }
  for (; i < plates.length; i += 1) {
    const plate = plates[i];
    if (plate) plate.visible = false;
  }
  return placed;
}
