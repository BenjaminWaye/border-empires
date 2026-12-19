import {
  BufferGeometry,
  DoubleSide,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene
} from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import {
  createObservatoryRangeBorderGeometry,
  createObservatoryRangeFillGeometry,
  observatoryRangeBorderSegmentCount,
  observatoryRangeFillVertexCount,
  writeObservatoryRangeBorderGeometry,
  writeObservatoryRangeFillGeometry,
  type ObservatoryRangeBorderGeometryInputs
} from "../client-map-3d-observatory-range/client-map-3d-observatory-range.js";
import {
  HYDROWORKS_RADIUS,
  placementRadius,
  tileIsPlacementBeneficiary
} from "../client-structure-effects/client-structure-effects.js";
import type { ClientState } from "../client-state/client-state.js";
import { afcPlacementMarkerValid } from "../client-afc-call-down/client-afc-call-down.js";
import { afcPlacementDoomedTiles } from "../client-afc-landing-plan/client-afc-landing-plan.js";
import { createBeaconPlacementOverlay, tileCornerMeanY } from "../client-map-3d-beacon-placement-overlay/client-map-3d-beacon-placement-overlay.js";
import { REACH_RADIUS_BY_KIND } from "../client-reach-overlay/client-reach-overlay-anchor-disk.js";
import type { Tile, TileVisibilityState } from "../client-types.js";
import { createRefineryHighlight3D } from "../client-refineries/refinery-highlight-3d.js";

const RANGE_RISE_ABOVE_HEIGHTFIELD = 0.012;
const BENEFICIARY_RISE_ABOVE_HEIGHTFIELD = 0.014;
const MAX_PLACEMENT_RADIUS = HYDROWORKS_RADIUS;
const MAX_BENEFICIARY_TILES = (MAX_PLACEMENT_RADIUS * 2 + 1) ** 2;

export type PlacementOverlaySyncDeps = {
  state: ClientState;
  // Scene-space anchor for toroidDelta placement — client-map-3d.ts's sceneOrigin
  // (the last committed terrain rebuild's window), NOT the live camera. This
  // syncs every render frame, so drifting camera position inside the rebuild
  // pad would otherwise separate the preview/range ring/beneficiary highlights
  // from the ground tiles they sit on.
  sceneOrigin: { camX: number; camY: number };
  keyFor: (x: number, y: number) => string;
  wrapX: (x: number) => number;
  wrapY: (y: number) => number;
  tileVisibilityStateAt: (x: number, y: number, tile?: Tile) => TileVisibilityState;
  isPlacementValidForTile: (tile: Tile | undefined) => boolean;
  cornerYAt: (x: number, y: number) => number;
  /** The frame's clock for the beacon's growing reach; performance.now() when absent. */
  nowMs?: number;
};

export type PlacementRangeOverlay = {
  readonly sync: (deps: PlacementOverlaySyncDeps) => void;
};

// Renders the building-placement radius ring (yellow when valid, red when
// invalid) plus a green highlight on every tile within radius that would
// benefit from the structure being placed (HYDROGARDEN tiles for
// Hydroworks). A Relay Beacon gets its reach-radius ring
// here too, with its new-reach tint drawn by
// client-map-3d-beacon-placement-overlay.ts. Beneficiary highlighting is bounded to
// MAX_BENEFICIARY_TILES (441 at the current largest radius, 10) regardless
// of world/map size.
export const createPlacementRangeOverlay = (scene: Scene): PlacementRangeOverlay => {
  const validMaterial = new LineBasicMaterial({ color: "#f5d742", transparent: true, opacity: 0.65, depthTest: false, depthWrite: false });
  const validFillMaterial = new MeshBasicMaterial({ toneMapped: false, color: "#f5d742", transparent: true, opacity: 0.12, depthTest: false, depthWrite: false, side: DoubleSide });
  const invalidMaterial = new LineBasicMaterial({ color: "#dc5050", transparent: true, opacity: 0.65, depthTest: false, depthWrite: false });
  const invalidFillMaterial = new MeshBasicMaterial({ toneMapped: false, color: "#dc5050", transparent: true, opacity: 0.12, depthTest: false, depthWrite: false, side: DoubleSide });

  const maxSegments = observatoryRangeBorderSegmentCount(MAX_PLACEMENT_RADIUS);
  const maxFillVertices = observatoryRangeFillVertexCount(MAX_PLACEMENT_RADIUS);
  const marker = new LineSegments(createObservatoryRangeBorderGeometry(maxSegments), validMaterial);
  const fill = new Mesh(createObservatoryRangeFillGeometry(maxFillVertices), validFillMaterial);
  marker.visible = false;
  fill.visible = false;
  marker.renderOrder = 15;
  fill.renderOrder = 14;
  marker.frustumCulled = false;
  fill.frustumCulled = false;

  const benefitGeometry = new PlaneGeometry(0.92, 0.92);
  benefitGeometry.rotateX(-Math.PI * 0.5);
  const benefitMaterial = new MeshBasicMaterial({ toneMapped: false,
    color: "#50dc6e",
    transparent: true,
    opacity: 0.42,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide
  });
  const benefitFill = new InstancedMesh(benefitGeometry, benefitMaterial, MAX_BENEFICIARY_TILES);
  benefitFill.frustumCulled = false;
  benefitFill.renderOrder = 13;
  benefitFill.count = 0;
  benefitFill.visible = false;

  // Buildings a Build AFC landing would blow up: a red tile each, at most the 9 of its footprint
  // (2D parity: client-placement-preview-2d.ts).
  const doomedMaterial = new MeshBasicMaterial({ toneMapped: false, color: "#e63c32", transparent: true, opacity: 0.5, depthTest: false, depthWrite: false, side: DoubleSide });
  const doomedFill = new InstancedMesh(benefitGeometry, doomedMaterial, 9);
  doomedFill.frustumCulled = false;
  doomedFill.renderOrder = 16;
  doomedFill.count = 0;
  doomedFill.visible = false;

  scene.add(marker, fill, benefitFill, doomedFill);
  const beaconOverlay = createBeaconPlacementOverlay(scene);
  // The refinery pickers' reach / field highlight (2D parity: client-refineries/refinery-canvas-2d.ts).
  const refineryHighlight = createRefineryHighlight3D(scene);

  const tempMatrix = new Matrix4();

  const syncBeneficiaryHighlights = (
    deps: PlacementOverlaySyncDeps,
    structureType: "HYDROWORKS",
    centerX: number,
    centerY: number,
    radius: number
  ): void => {
    let count = 0;
    for (let dy = -radius; dy <= radius && count < MAX_BENEFICIARY_TILES; dy += 1) {
      for (let dx = -radius; dx <= radius && count < MAX_BENEFICIARY_TILES; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const wx = deps.wrapX(centerX + dx);
        const wy = deps.wrapY(centerY + dy);
        const tile = deps.state.tiles.get(deps.keyFor(wx, wy));
        if (!tile) continue;
        if (deps.tileVisibilityStateAt(wx, wy, tile) !== "visible") continue;
        if (!tileIsPlacementBeneficiary(tile, structureType, deps.state.me)) continue;
        const localX = toroidDelta(deps.sceneOrigin.camX, wx, WORLD_WIDTH) + 0.5;
        const localZ = toroidDelta(deps.sceneOrigin.camY, wy, WORLD_HEIGHT) + 0.5;
        tempMatrix.makeTranslation(localX, tileCornerMeanY(deps.cornerYAt, wx, wy) + BENEFICIARY_RISE_ABOVE_HEIGHTFIELD, localZ);
        benefitFill.setMatrixAt(count, tempMatrix);
        count += 1;
      }
    }
    benefitFill.count = count;
    benefitFill.visible = count > 0;
    if (count > 0) {
      benefitFill.instanceMatrix.clearUpdateRanges();
      benefitFill.instanceMatrix.addUpdateRange(0, benefitFill.count * 16);
      benefitFill.instanceMatrix.needsUpdate = true;
    }
  };

  const syncDoomedHighlights = (deps: PlacementOverlaySyncDeps): void => {
    const doomed = afcPlacementDoomedTiles(deps.state).slice(0, 9);
    doomed.forEach(({ x, y }, index) => {
      const localX = toroidDelta(deps.sceneOrigin.camX, x, WORLD_WIDTH) + 0.5;
      const localZ = toroidDelta(deps.sceneOrigin.camY, y, WORLD_HEIGHT) + 0.5;
      tempMatrix.makeTranslation(localX, tileCornerMeanY(deps.cornerYAt, x, y) + BENEFICIARY_RISE_ABOVE_HEIGHTFIELD, localZ);
      doomedFill.setMatrixAt(index, tempMatrix);
    });
    doomedFill.count = doomed.length;
    doomedFill.visible = doomed.length > 0;
    if (doomed.length > 0) doomedFill.instanceMatrix.needsUpdate = true;
  };

  const sync = (deps: PlacementOverlaySyncDeps): void => {
    marker.visible = false;
    fill.visible = false;
    benefitFill.visible = false;
    benefitFill.count = 0;
    doomedFill.visible = false;
    doomedFill.count = 0;
    beaconOverlay.sync(deps);
    refineryHighlight.sync(deps);
    const pending = deps.state.afcRecovery?.pending;
    const placement = deps.state.buildingPlacement.active ? deps.state.buildingPlacement : pending ? { x: pending.x, y: pending.y, structureType: "AFC" as const } : undefined;
    if (!placement) return;
    const { x, y, structureType } = placement;
    if (structureType === "") return;
    const tile = deps.state.tiles.get(deps.keyFor(x, y));
    // A called-down AFC may land on fogged ground (Orbital Drop Clearance), never unexplored.
    const seen = deps.tileVisibilityStateAt(x, y, tile);
    if (seen === "unexplored" || (seen === "fogged" && structureType !== "AFC_CALL_DOWN")) return;
    const valid = afcPlacementMarkerValid(deps.state.buildingPlacement.active, Boolean(pending), deps.isPlacementValidForTile(tile));
    // A valid Relay Beacon spot shows its reach growing instead of a range square (client-map-3d-beacon-placement-overlay.ts).
    if (valid && structureType === "RELAY_BEACON") return;
    const radius =
      structureType === "AFC" || structureType === "AFC_CALL_DOWN" ? 1.5 : structureType === "RELAY_BEACON" ? REACH_RADIUS_BY_KIND.OUTPOST : placementRadius(structureType);

    if (structureType === "HYDROWORKS") syncBeneficiaryHighlights(deps, structureType, x, y, radius);
    if (structureType === "AFC") syncDoomedHighlights(deps);

    marker.material = valid ? validMaterial : invalidMaterial;
    fill.material = valid ? validFillMaterial : invalidFillMaterial;
    const rangeGeometryInputs: ObservatoryRangeBorderGeometryInputs = {
      selectedX: x,
      selectedY: y,
      camX: deps.sceneOrigin.camX,
      camY: deps.sceneOrigin.camY,
      radius,
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      wrapX: deps.wrapX,
      wrapY: deps.wrapY,
      cornerYAt: deps.cornerYAt,
      riseAboveSurface: RANGE_RISE_ABOVE_HEIGHTFIELD
    };
    writeObservatoryRangeBorderGeometry(marker.geometry as BufferGeometry, rangeGeometryInputs);
    writeObservatoryRangeFillGeometry(fill.geometry as BufferGeometry, rangeGeometryInputs);
    marker.visible = true;
    fill.visible = true;
  };

  return { sync };
};
