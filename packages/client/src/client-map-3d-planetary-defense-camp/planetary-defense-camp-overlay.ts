// True-3D Planetary Defense camps (owner decision 2026-12-07). A camp is a
// Planetary Defense garrison: its SETTLED tile (isPlanetaryDefenseCampTile).
//
//   - On open land the camp is an outpost: the pillbox model with its
//     barricade and checkpoint, filling the tile.
//   - New camps form when the force captures a town or a dock
//     (docs/planetary-defense-camps-plan.md). That tile keeps its town or
//     harbour model, so it gets only the war banner, planted at the tile's
//     front-right corner (PLANETARY_DEFENSE_BANNER_OFFSET) where the towers do
//     not hide it -- the town must still read as a town a House can win back.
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

/** Banner height in tiles: above the tallest town towers (TOWN_GRID maxH
 * 0.34), so the emblem is not hidden behind a skyline. */
export const PLANETARY_DEFENSE_BANNER_HEIGHT = 0.55;
/** Where the banner stands, in tiles from the centre: the front-right corner
 * (+z faces the camera), in front of the skyline rather than inside it, and on
 * the same side as the 2D map's flag. */
export const PLANETARY_DEFENSE_BANNER_OFFSET = Object.freeze({ x: 0.3, z: 0.3 });
/** Matches OVERLAY_RISE_ABOVE_HEIGHTFIELD: models sit just on the surface. */
const SEAT_RISE = 0.003;

export type PlanetaryDefenseCampOverlay = {
  readonly clear: () => void;
  readonly addCamp: (kind: PlanetaryDefenseCampKind, sceneX: number, sceneZ: number, surfaceY: number) => void;
  readonly commit: () => void;
  readonly dispose: () => void;
};

type Pool = {
  readonly url: string;
  readonly scale: number;
  readonly offset: { readonly x: number; readonly z: number };
  readonly positions: Vector3[];
  readonly meshes: InstancedMesh[];
};

export const createPlanetaryDefenseCampOverlay = (scene: Scene, maxTiles: number): PlanetaryDefenseCampOverlay => {
  const pools: Record<PlanetaryDefenseCampKind, Pool> = {
    outpost: { url: PLANETARY_DEFENSE_CAMP_MODEL_URL, scale: 1, offset: { x: 0, z: 0 }, positions: [], meshes: [] },
    banner: {
      url: PLANETARY_DEFENSE_BANNER_MODEL_URL,
      scale: PLANETARY_DEFENSE_BANNER_HEIGHT,
      offset: PLANETARY_DEFENSE_BANNER_OFFSET,
      positions: [],
      meshes: []
    }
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
    addCamp: (kind, sceneX, sceneZ, surfaceY) => {
      const pool = pools[kind];
      if (pool.positions.length >= maxTiles) return;
      pool.positions.push(new Vector3(sceneX + pool.offset.x, surfaceY + SEAT_RISE, sceneZ + pool.offset.z));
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
