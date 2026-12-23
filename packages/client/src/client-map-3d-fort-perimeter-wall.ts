import { BoxGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3, type Scene } from "three";
import type { FortVariant } from "@border-empires/shared";
import {
  FORT_PERIMETER_WALL_STYLES,
  fortPerimeterSnapshot,
  fortPerimeterWallEdges,
  type FortPerimeterCoverage,
  type FortPerimeterCoverageState
} from "./client-fort-perimeter/client-fort-perimeter.js";
import { fortPerimeterCollapseProgress, fortPerimeterCollapses, type FortPerimeterCollapse } from "./client-fort-perimeter/client-fort-perimeter-collapse.js";
import type { Tile } from "./client-types.js";

// True-3D half of the fort perimeter wall (rule and 2D fallback:
// client-fort-perimeter.ts). Each open side of a covered tile gets a wall
// segment in the style of the strongest tier covering it
// (FORT_PERIMETER_WALL_STYLES: wooden fence, stone, titanium, dark metal),
// inset to sit just inside the territory edge so it never overlaps buildings
// in the middle of the tile. Palisade fences carry stakes along the top;
// the stone and metal walls carry battlements. A wall whose fort was purged,
// captured or lost (client-fort-perimeter-collapse.ts) loses its battlements,
// tips outward and sinks into the ground over FORT_PERIMETER_COLLAPSE_MS.

const VARIANTS: readonly FortVariant[] = ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"];
const TOPPINGS_PER_SEGMENT = 4;

export type FortPerimeterWallOverlay3D = {
  /** Called once per terrain rebuild, before the per-tile pass. */
  readonly begin: (state: FortPerimeterCoverageState) => void;
  /** (sceneX, sceneZ) is the tile centre, surfaceY the terrain height there. */
  readonly addTile: (tile: Tile | undefined, sceneX: number, sceneZ: number, surfaceY: number) => void;
  readonly commit: () => void;
  readonly boundaryPassed: () => boolean;
  /** Per-frame: animates collapsing segments. */
  readonly tick: () => void;
  readonly dispose: () => void;
};

type Segment = { x: number; y: number; z: number; alongZ: boolean };
/** `outward` is the sign along the wall's normal axis (z for alongZ=false, x otherwise) that points out of the old walled area. */
type FallingSegment = Segment & { readonly outward: 1 | -1; readonly collapse: FortPerimeterCollapse };

type TierMeshes = {
  readonly wall: InstancedMesh;
  readonly topping: InstancedMesh;
  readonly half: number;
  readonly height: number;
  readonly toppingHeight: number;
  segments: Segment[];
  falling: FallingSegment[];
};

const tierMeshes = (scene: Scene, variant: FortVariant, maxSegments: number): TierMeshes => {
  const style = FORT_PERIMETER_WALL_STYLES[variant];
  const material = new MeshStandardMaterial({ color: style.color, roughness: style.roughness, metalness: style.metalness, flatShading: true });
  // Slightly longer than a tile so neighbouring segments overlap at corners.
  const wall = new InstancedMesh(new BoxGeometry(1 + style.thickness, style.height, style.thickness), material, maxSegments);
  const posts = style.topping === "posts";
  const toppingHeight = posts ? style.height * 0.6 : style.height * 0.35;
  const toppingWidth = posts ? style.thickness * 0.8 : 1 / (TOPPINGS_PER_SEGMENT * 2);
  const topping = new InstancedMesh(new BoxGeometry(toppingWidth, toppingHeight, style.thickness * (posts ? 0.8 : 1)), material, maxSegments * TOPPINGS_PER_SEGMENT);
  for (const mesh of [wall, topping]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return { wall, topping, half: 0.5 - style.thickness / 2, height: style.height, toppingHeight, segments: [], falling: [] };
};

export const createFortPerimeterWallOverlay3D = (scene: Scene, maxSegments: number): FortPerimeterWallOverlay3D => {
  const tiers = new Map(VARIANTS.map((variant) => [variant, tierMeshes(scene, variant, maxSegments)] as const));
  let coverage: FortPerimeterCoverage | undefined;
  let nextDisabledExpiryAt = Infinity;
  let collapses: ReadonlyMap<string, FortPerimeterCollapse> = new Map();
  const axisX = new Vector3(1, 0, 0);
  const axisZ = new Vector3(0, 0, 1);
  const tilt = new Matrix4();
  const squash = new Matrix4();
  const lift = new Matrix4();
  const matrix = new Matrix4();
  const rotateToZ = new Matrix4().makeRotationY(Math.PI / 2);
  const place = (mesh: InstancedMesh, index: number, x: number, y: number, z: number, alongZ: boolean): void => {
    if (alongZ) matrix.copy(rotateToZ).setPosition(x, y, z);
    else matrix.makeTranslation(x, y, z);
    mesh.setMatrixAt(index, matrix);
  };

  const addFalling = (tile: Tile, sceneX: number, sceneZ: number, surfaceY: number): void => {
    const collapse = collapses.get(`${tile.x},${tile.y}`);
    if (!collapse) return;
    const { edges } = collapse;
    const tier = tiers.get(edges.variant)!;
    if (tier.falling.length + 4 > maxSegments) return;
    const y = surfaceY + tier.height / 2;
    if (edges.north) tier.falling.push({ x: sceneX, y, z: sceneZ - tier.half, alongZ: false, outward: -1, collapse });
    if (edges.south) tier.falling.push({ x: sceneX, y, z: sceneZ + tier.half, alongZ: false, outward: 1, collapse });
    if (edges.west) tier.falling.push({ x: sceneX - tier.half, y, z: sceneZ, alongZ: true, outward: -1, collapse });
    if (edges.east) tier.falling.push({ x: sceneX + tier.half, y, z: sceneZ, alongZ: true, outward: 1, collapse });
  };

  // Falling segments sit after the standing ones in the same wall mesh. The
  // fall accelerates: the wall pivots on its base, tipping up to ~70 degrees
  // outward while it shrinks and drops below the terrain, which hides it by the end.
  const placeFalling = (tier: TierMeshes, nowMs: number): boolean => {
    const capacity = maxSegments - tier.segments.length;
    let count = 0;
    for (const segment of tier.falling) {
      if (count >= capacity) break;
      const progress = fortPerimeterCollapseProgress(segment.collapse, nowMs);
      if (progress >= 1) continue;
      const eased = progress * progress;
      const angle = eased * 1.2;
      // Rotating about +x lifts the top toward +z; about +z, toward -x.
      if (segment.alongZ) tilt.makeRotationAxis(axisZ, -segment.outward * angle).multiply(rotateToZ);
      else tilt.makeRotationAxis(axisX, segment.outward * angle);
      squash.makeScale(1, 1 - 0.4 * eased, 1);
      // The box is centred: lift it so its base sits on the pivot, then rotate about the base.
      lift.makeTranslation(0, tier.height / 2, 0);
      const baseY = segment.y - tier.height / 2 - eased * tier.height * 1.5;
      matrix.makeTranslation(segment.x, baseY, segment.z).multiply(tilt).multiply(squash).multiply(lift);
      tier.wall.setMatrixAt(tier.segments.length + count, matrix);
      count += 1;
    }
    tier.wall.count = tier.segments.length + count;
    tier.wall.instanceMatrix.needsUpdate = true;
    return count > 0;
  };

  return {
    begin: (state) => {
      for (const tier of tiers.values()) {
        tier.segments = [];
        tier.falling = [];
      }
      const snapshot = fortPerimeterSnapshot(state);
      coverage = snapshot.coverage;
      nextDisabledExpiryAt = snapshot.nextDisabledExpiryAt;
      collapses = fortPerimeterCollapses.active(Date.now());
    },
    boundaryPassed: () => Date.now() >= nextDisabledExpiryAt,
    addTile: (tile, sceneX, sceneZ, surfaceY) => {
      if (tile && collapses.size > 0) addFalling(tile, sceneX, sceneZ, surfaceY);
      if (!tile || !coverage || coverage.size === 0) return;
      const edges = fortPerimeterWallEdges(tile, coverage);
      if (!edges) return;
      const tier = tiers.get(edges.variant)!;
      if (tier.segments.length + 4 > maxSegments) return;
      const y = surfaceY + tier.height / 2;
      if (edges.north) tier.segments.push({ x: sceneX, y, z: sceneZ - tier.half, alongZ: false });
      if (edges.south) tier.segments.push({ x: sceneX, y, z: sceneZ + tier.half, alongZ: false });
      if (edges.west) tier.segments.push({ x: sceneX - tier.half, y, z: sceneZ, alongZ: true });
      if (edges.east) tier.segments.push({ x: sceneX + tier.half, y, z: sceneZ, alongZ: true });
    },
    commit: () => {
      for (const tier of tiers.values()) {
        tier.wall.count = tier.segments.length;
        tier.topping.count = tier.segments.length * TOPPINGS_PER_SEGMENT;
        tier.segments.forEach((segment, i) => {
          place(tier.wall, i, segment.x, segment.y, segment.z, segment.alongZ);
          const toppingY = segment.y + tier.height / 2 + tier.toppingHeight / 2;
          for (let k = 0; k < TOPPINGS_PER_SEGMENT; k += 1) {
            const along = (k + 0.5) / TOPPINGS_PER_SEGMENT - 0.5;
            const x = segment.alongZ ? segment.x : segment.x + along;
            const z = segment.alongZ ? segment.z + along : segment.z;
            place(tier.topping, i * TOPPINGS_PER_SEGMENT + k, x, toppingY, z, segment.alongZ);
          }
        });
        tier.wall.instanceMatrix.needsUpdate = true;
        tier.topping.instanceMatrix.needsUpdate = true;
        placeFalling(tier, Date.now());
      }
    },
    tick: () => {
      const nowMs = Date.now();
      for (const tier of tiers.values()) {
        if (tier.falling.length === 0) continue;
        if (!placeFalling(tier, nowMs)) tier.falling = [];
      }
    },
    dispose: () => {
      for (const tier of tiers.values()) {
        for (const mesh of [tier.wall, tier.topping]) {
          scene.remove(mesh);
          mesh.geometry.dispose();
        }
        (tier.wall.material as MeshStandardMaterial).dispose();
      }
    }
  };
};
