// True-3D Planetary Defense camps (owner decision 2026-12-07). A camp is a
// Planetary Defense garrison: its SETTLED tile (isPlanetaryDefenseCampTile).
//
//   - On open land the camp is an outpost: the pillbox model with its
//     barricade and checkpoint, filling the tile.
//   - New camps form when the force captures a town or a dock
//     (docs/planetary-defense-camps-plan.md). That tile keeps its town or
//     harbour model, so it gets only the war banner -- the town must still
//     read as a town a House can win back. On a town it stands at the front
//     edge (PLANETARY_DEFENSE_BANNER_OFFSET), clear of every tower, where the
//     skyline does not hide it; on a dock it stays in the middle, because the
//     pier turns toward the water and could be at any edge.
//
// The patrolling soldiers on both are client-map-3d-planetary-defense-overlay's;
// it forwards each camp tile here. The 2D canvas twin is
// client-map-render/client-map-render-planetary-defense-camp.ts.
import { InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import type { Scene } from "three";
import {
  loadCampModelParts,
  PLANETARY_DEFENSE_BANNER_MODEL_URL,
  PLANETARY_DEFENSE_CAMP_MODEL_URL,
  type CampModelPart
} from "./planetary-defense-camp-assets.js";
import type { PlanetaryDefenseCampKind } from "../client-planetary-defense-style.js";

/** Banner height in tiles. */
export const PLANETARY_DEFENSE_BANNER_HEIGHT = 0.55;
/** Where a town's banner stands, in tiles from the centre: the front edge,
 * right of centre (+z faces the camera, so this is the bottom-right of the
 * tile on screen, where the 2D map plants its flag too). The cloth's back
 * stays outside every town's footprint (TOWN_FOOTPRINT_RADIUS in the asset
 * test), so it stands in front of the skyline, never inside it. */
export const PLANETARY_DEFENSE_BANNER_OFFSET = Object.freeze({ x: 0.3, z: 0.45 });
const NO_OFFSET = Object.freeze({ x: 0, z: 0 });
/** Matches OVERLAY_RISE_ABOVE_HEIGHTFIELD: models sit just on the surface. */
const SEAT_RISE = 0.003;

export type PlanetaryDefenseCampOverlay = {
  readonly clear: () => void;
  /** `atDock`: a banner on a dock stays centred (see the header). */
  readonly addCamp: (kind: PlanetaryDefenseCampKind, sceneX: number, sceneZ: number, surfaceY: number, atDock?: boolean) => void;
  readonly commit: () => void;
  readonly dispose: () => void;
};

type Pool = {
  readonly url: string;
  readonly scale: number;
  readonly positions: Vector3[];
  readonly meshes: InstancedMesh[];
};

export const createPlanetaryDefenseCampOverlay = (scene: Scene, maxTiles: number): PlanetaryDefenseCampOverlay => {
  const pools: Record<PlanetaryDefenseCampKind, Pool> = {
    outpost: { url: PLANETARY_DEFENSE_CAMP_MODEL_URL, scale: 1, positions: [], meshes: [] },
    banner: { url: PLANETARY_DEFENSE_BANNER_MODEL_URL, scale: PLANETARY_DEFENSE_BANNER_HEIGHT, positions: [], meshes: [] }
  };
  let disposed = false;
  const matrix = new Matrix4();
  const identity = new Quaternion();
  const scale = new Vector3();

  const apply = (pool: Pool): void => {
    const count = pool.positions.length;
    scale.setScalar(pool.scale);
    for (let i = 0; i < count; i++) {
      matrix.compose(pool.positions[i]!, identity, scale);
      for (const mesh of pool.meshes) mesh.setMatrixAt(i, matrix);
    }
    for (const mesh of pool.meshes) {
      mesh.count = count;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const attach = (pool: Pool, parts: readonly CampModelPart[]): void => {
    for (const part of parts) {
      const mesh = new InstancedMesh(part.geometry, part.material, maxTiles);
      mesh.name = `planetary-defense-camp-${pool === pools.banner ? "banner" : "outpost"}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      pool.meshes.push(mesh);
      scene.add(mesh);
    }
    apply(pool);
  };

  for (const pool of Object.values(pools)) {
    void loadCampModelParts(pool.url).then(
      (parts) => { if (!disposed) attach(pool, parts); },
      (err: unknown) => { console.error(`Planetary Defense camp model ${pool.url} failed to load`, err); }
    );
  }

  return {
    clear: () => { for (const pool of Object.values(pools)) pool.positions.length = 0; },
    addCamp: (kind, sceneX, sceneZ, surfaceY, atDock = false) => {
      const pool = pools[kind];
      if (pool.positions.length >= maxTiles) return;
      const offset = kind === "banner" && !atDock ? PLANETARY_DEFENSE_BANNER_OFFSET : NO_OFFSET;
      pool.positions.push(new Vector3(sceneX + offset.x, surfaceY + SEAT_RISE, sceneZ + offset.z));
    },
    commit: () => { for (const pool of Object.values(pools)) apply(pool); },
    dispose: () => {
      disposed = true;
      for (const pool of Object.values(pools)) {
        // Geometry and textures are the shared, cached load: remove the
        // instances only (InstancedMesh.dispose frees its own buffers).
        for (const mesh of pool.meshes) { scene.remove(mesh); mesh.dispose(); }
        pool.meshes.length = 0;
        pool.positions.length = 0;
      }
    }
  };
};
