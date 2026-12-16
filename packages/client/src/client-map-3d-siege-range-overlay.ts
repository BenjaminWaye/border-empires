import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, type Scene } from "three";
import {
  SIEGE_RANGE_ALPHA,
  SIEGE_RANGE_COLOR,
  SIEGE_RANGE_OUTWARD,
  SIEGE_RANGE_SIDES,
  ownSiegeRangeField,
  siegeRangeChevronAt,
  siegeRangeEdges,
  type SiegeRangeField,
  type SiegeRangeState
} from "./client-siege-range/client-siege-range.js";
import type { Tile } from "./client-types.js";

// True-3D half of the always-on siege range outline (rule and look:
// client-siege-range.ts; 2D: drawSiegeRangeTile2D). Instanced flat strips,
// as for the Aether Tower shield edge (client-map-3d-aether-protection-edges.ts),
// because WebGL lines are 1px wide on most platforms. Each tile edge where the
// range ends gets two dashes; every third gets an open arrowhead pointing out.

const DASH_LENGTH = 0.3; // tiles; two per edge with 0.2 gaps, seamless across tiles
const DASH_WIDTH = 0.05;
const RISE_ABOVE_HEIGHTFIELD = 0.016;
const CHEVRON_ARM = 0.17;
const CHEVRON_WIDTH = 0.045;

export type SiegeRangeOverlay3D = {
  /** Called once per terrain rebuild, before the per-tile pass. */
  readonly begin: (state: SiegeRangeState) => void;
  readonly addTile: (tile: Tile | undefined, sceneX: number, sceneZ: number, surfaceY: number) => void;
  readonly commit: () => void;
  readonly dispose: () => void;
};

/** Flat open "V" in the XZ plane, tip at +Z (scene south), base centred on the origin. */
const chevronGeometry = (): BufferGeometry => {
  const tipZ = 0.13;
  const arms: Array<[number, number]> = [[-CHEVRON_ARM * 0.75, 0], [CHEVRON_ARM * 0.75, 0]];
  const positions: number[] = [];
  for (const [bx, bz] of arms) {
    // A thin quad from the base corner to the tip.
    const dx = 0 - bx;
    const dz = tipZ - bz;
    const len = Math.hypot(dx, dz);
    const nx = (-dz / len) * (CHEVRON_WIDTH / 2);
    const nz = (dx / len) * (CHEVRON_WIDTH / 2);
    const a = [bx + nx, 0, bz + nz], b = [bx - nx, 0, bz - nz], c = [0 - nx, 0, tipZ - nz], d = [0 + nx, 0, tipZ + nz];
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  return geometry;
};

const ROTATION_FOR_SIDE = {
  south: 0,
  east: Math.PI / 2,
  north: Math.PI,
  west: -Math.PI / 2
} as const;

export const createSiegeRangeOverlay3D = (scene: Scene, maxTiles: number): SiegeRangeOverlay3D => {
  const material = new MeshBasicMaterial({ toneMapped: false, color: new Color(SIEGE_RANGE_COLOR), transparent: true, opacity: SIEGE_RANGE_ALPHA, depthTest: false, depthWrite: false, side: DoubleSide });
  const dashGeometry = new PlaneGeometry(DASH_LENGTH, DASH_WIDTH).rotateX(-Math.PI / 2);
  const chevrons = chevronGeometry();
  const maxDashes = maxTiles * 2;
  const dashMesh = new InstancedMesh(dashGeometry, material, maxDashes);
  const chevronMesh = new InstancedMesh(chevrons, material, maxTiles);
  for (const mesh of [dashMesh, chevronMesh]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 23; // with the Aether shield edge: above ground washes, under selection rings
    scene.add(mesh);
  }

  let field: SiegeRangeField = new Set();
  let dashCount = 0;
  let chevronCount = 0;
  const matrix = new Matrix4();
  const rotation = new Matrix4();

  const begin = (state: SiegeRangeState): void => {
    field = ownSiegeRangeField(state);
    dashCount = 0;
    chevronCount = 0;
  };

  const addTile = (tile: Tile | undefined, sceneX: number, sceneZ: number, surfaceY: number): void => {
    if (!tile || field.size === 0) return;
    const edges = siegeRangeEdges(tile.x, tile.y, field);
    const y = surfaceY + RISE_ABOVE_HEIGHTFIELD;
    for (const side of SIEGE_RANGE_SIDES) {
      if (!edges[side]) continue;
      const out = SIEGE_RANGE_OUTWARD[side];
      const mx = sceneX + out.dx * 0.5;
      const mz = sceneZ + out.dy * 0.5;
      const alongZ = out.dx !== 0;
      for (const offset of [-0.25, 0.25]) {
        if (dashCount >= maxDashes) break;
        rotation.makeRotationY(alongZ ? Math.PI / 2 : 0);
        matrix.copy(rotation).setPosition(alongZ ? mx : mx + offset, y, alongZ ? mz + offset : mz);
        dashMesh.setMatrixAt(dashCount, matrix);
        dashCount += 1;
      }
      if (chevronCount >= maxTiles || !siegeRangeChevronAt(tile.x, tile.y, side)) continue;
      rotation.makeRotationY(ROTATION_FOR_SIDE[side]);
      matrix.copy(rotation).setPosition(mx + out.dx * 0.09, y, mz + out.dy * 0.09);
      chevronMesh.setMatrixAt(chevronCount, matrix);
      chevronCount += 1;
    }
  };

  const commit = (): void => {
    dashMesh.count = dashCount;
    chevronMesh.count = chevronCount;
    dashMesh.instanceMatrix.needsUpdate = true;
    chevronMesh.instanceMatrix.needsUpdate = true;
  };

  const dispose = (): void => {
    scene.remove(dashMesh);
    scene.remove(chevronMesh);
    dashGeometry.dispose();
    chevrons.dispose();
    material.dispose();
  };

  return { begin, addTile, commit, dispose };
};
