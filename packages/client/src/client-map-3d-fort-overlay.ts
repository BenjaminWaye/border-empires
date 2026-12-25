import { createPostBatch } from "./client-garrison-post/post-3d.js";
import {
  BoxGeometry,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  Texture,
  Vector3
} from "three";
import {
  fortificationOpeningSides,
  recordForEachFortificationOpening,
  type FortificationOpening,
  type FortificationOverlayKind
} from "./client-fortification-overlays/client-fortification-overlays.js";
import { applyBuildingEnvMap } from "./client-map-3d-building-envmap/client-map-3d-building-envmap.js";
import { createSiegeMachineOverlay } from "./client-map-3d-siege-machine-overlay.js";
import type { SiegeFireSource } from "./client-siege-fire-animation/siege-fire-curves.js";
import { CONSTRUCTION_PHASES, type ConstructionSite } from "./client-construction-phase/client-construction-phase.js";
import { createLazyConstructionPresentation } from "./client-map-3d-construction/client-map-3d-construction-presentation.js";
import { FORT_CONSTRUCTION_LAYOUT } from "./client-map-3d-construction/client-map-3d-construction-layout.js";
import { fortBreachLayout, type BreachBlock, type BreachDimensions, type FortBreachLayout } from "./client-map-3d-fort-breach/client-map-3d-fort-breach.js";
import type { BuildingSkin } from "./client-building-skin/building-skin.js";
import { createFortSkinLayer } from "./client-building-skin/fort-skin-layer.js";

// Fort 3D overlay: stone, wood, and the two metal fort-ladder variants
// (TITANIUM_BASTION, THUNDER_BASTION) each get a 4-wall + 4-corner-tower
// silhouette (no floor — terrain shows through) with every wall that
// touches a same-owner fort omitted, mirroring `fortificationOpeningForTile`.
// SIEGE_BATTERY is an armored siege machine with a big forward cannon and
// a rotating aether targeting head, built by
// client-map-3d-siege-machine-overlay.ts. RELAY_BEACON has its own dedicated
// overlay (client-map-3d-relay-beacon-overlay.ts).
//
// A fort tier whose owner shows a building skin is drawn through that skin's
// own meshes instead (client-building-skin/fort-skin-layer.ts): the same
// boxes and transforms, with the skin's armour detail and light.

const TILE_HALF = 0.46;

const WALL_LENGTH = 0.86;
const WALL_THICKNESS = 0.08;
const WALL_HEIGHT = 0.42;
const WALL_OFFSET = TILE_HALF - WALL_THICKNESS * 0.5;
const WALL_Y = WALL_HEIGHT * 0.5;

const TOWER_SIDE = 0.16;
const TOWER_HEIGHT = 0.58;
const TOWER_OFFSET = TILE_HALF - TOWER_SIDE * 0.5;
const TOWER_Y = TOWER_HEIGHT * 0.5;
// What a building standing inside the walls must stay clear of: the walls' inner faces, and the
// corner towers' inner edges (a tower only blocks where both axes pass this bound).
export const FORT_WALL_INNER = WALL_OFFSET - WALL_THICKNESS * 0.5;
export const FORT_TOWER_INNER = TOWER_OFFSET - TOWER_SIDE * 0.5;

const BREACH_DIMENSIONS: BreachDimensions = {
  wallLength: WALL_LENGTH, wallHeight: WALL_HEIGHT, wallThickness: WALL_THICKNESS, wallOffset: WALL_OFFSET,
  towerSide: TOWER_SIDE, towerHeight: TOWER_HEIGHT, towerOffset: TOWER_OFFSET
};
// Loose wall stone from breached forts (client-map-3d-fort-breach.ts), per material.
const MAX_BREACH_BLOCKS = 128 * 32;

const STONE_WALL_COLOR = "#aea99c";
const STONE_TOWER_COLOR = "#b8b3a4";
const WOOD_WALL_COLOR = "#8a6a47";
const WOOD_TOWER_COLOR = "#9a7a55";
const TITANIUM_WALL_COLOR = "#9aa7b3";
const TITANIUM_TOWER_COLOR = "#b0bdc9";
const THUNDER_WALL_COLOR = "#4e5864";
const THUNDER_TOWER_COLOR = "#5e6874";

// A fort being built or removed (docs/construction-animation-plan.md, follow-up 2).
// `keepStanding` is an upgrade in progress: the previous tier is still up and
// defending, so it is drawn at full height with only the ambient work around it.
export type FortConstruction = { readonly site: ConstructionSite; readonly keepStanding: boolean };
export type FortOverlay = {
  readonly posts: ReturnType<typeof createPostBatch>;
  readonly clear: () => void;
  readonly addInstance: (
    worldX: number,
    worldZ: number,
    surfaceY: number,
    kind: FortificationOverlayKind,
    opening: FortificationOpening,
    /** Logical (wrapped) tile grid coords, used as the stability seed for
     *  the siege machine's per-tile jitter/phase. Omit for demo/story use. */
    wx?: number,
    wy?: number,
    /** SIEGE_BATTERY only: yaw (radians) aiming the machine at its nearest
     *  known rival tile. See siegeBatteryFacingRadiansForTile. */
    facingRad?: number,
    /** Fort tiers only: set while the fort is being built, upgraded or removed. */
    construction?: FortConstruction,
    /** Remembered under fog: the siege machine's head holds still. */
    frozen?: boolean,
    /** Fort tiers only: draw the fort breached (see client-map-3d-fort-breach.ts), laid out from this seed. */
    breachSeed?: number,
    /** Fort tiers only: the owner's building skin. */
    skin?: BuildingSkin
  ) => FortBreachLayout | undefined;
  /** True once a phase boundary passed that changes what a construction site laid out in the last rebuild shows. */
  readonly constructionBoundaryPassed: () => boolean;
  readonly commit: () => void;
  /** Per-frame hook for animated pieces (the siege machine's rotating aether head). */
  readonly tick: (nowMs: number, siegeFire?: SiegeFireSource) => void;
  readonly dispose: () => void;
};

type DirectionKey = "N" | "E" | "S" | "W";

const wallOffsetFor = (dir: DirectionKey): { dx: number; dz: number } => {
  switch (dir) {
    case "N": return { dx: 0, dz: -WALL_OFFSET };
    case "S": return { dx: 0, dz: WALL_OFFSET };
    case "E": return { dx: WALL_OFFSET, dz: 0 };
    case "W": return { dx: -WALL_OFFSET, dz: 0 };
  }
};

// Built once: addInstance runs per fort on every rebuild, including camera pans.
const OPEN_DIRECTIONS: Record<FortificationOpening, ReadonlySet<DirectionKey>> = recordForEachFortificationOpening(
  (opening) => new Set(fortificationOpeningSides(opening).map((side): DirectionKey => (side === "NORTH" ? "N" : side === "EAST" ? "E" : side === "SOUTH" ? "S" : "W")))
);

export const createFortOverlay = (scene: Scene, maxTiles: number, buildingEnvironmentTexture?: Texture): FortOverlay => {
  const posts = createPostBatch(scene, maxTiles);
  const wallAlongXGeometry = new BoxGeometry(WALL_LENGTH, WALL_HEIGHT, WALL_THICKNESS);
  const wallAlongZGeometry = new BoxGeometry(WALL_THICKNESS, WALL_HEIGHT, WALL_LENGTH);
  const towerGeometry = new BoxGeometry(TOWER_SIDE, TOWER_HEIGHT, TOWER_SIDE);
  const blockGeometry = new BoxGeometry(1, 1, 1);

  const stoneWallMaterial = new MeshStandardMaterial({ color: STONE_WALL_COLOR, roughness: 0.92, metalness: 0, flatShading: true });
  const stoneTowerMaterial = new MeshStandardMaterial({ color: STONE_TOWER_COLOR, roughness: 0.88, metalness: 0, flatShading: true });
  const woodWallMaterial = new MeshStandardMaterial({ color: WOOD_WALL_COLOR, roughness: 0.9, metalness: 0, flatShading: true });
  const woodTowerMaterial = new MeshStandardMaterial({ color: WOOD_TOWER_COLOR, roughness: 0.88, metalness: 0, flatShading: true });
  const titaniumWallMaterial = new MeshStandardMaterial({ color: TITANIUM_WALL_COLOR, roughness: 0.45, metalness: 0.7, flatShading: true });
  const titaniumTowerMaterial = new MeshStandardMaterial({ color: TITANIUM_TOWER_COLOR, roughness: 0.4, metalness: 0.75, flatShading: true });
  const thunderWallMaterial = new MeshStandardMaterial({ color: THUNDER_WALL_COLOR, roughness: 0.4, metalness: 0.8, flatShading: true });
  const thunderTowerMaterial = new MeshStandardMaterial({ color: THUNDER_TOWER_COLOR, roughness: 0.35, metalness: 0.85, flatShading: true });
  for (const mat of [
    stoneWallMaterial,
    stoneTowerMaterial,
    woodWallMaterial,
    woodTowerMaterial,
    titaniumWallMaterial,
    titaniumTowerMaterial,
    thunderWallMaterial,
    thunderTowerMaterial
  ]) {
    applyBuildingEnvMap(mat, buildingEnvironmentTexture);
  }
  const siegeMachine = createSiegeMachineOverlay(scene, maxTiles, buildingEnvironmentTexture);
  const presentation = createLazyConstructionPresentation(scene, buildingEnvironmentTexture);

  const buildKindMeshes = (wallMat: MeshStandardMaterial, towerMat: MeshStandardMaterial) => {
    const wallN = new InstancedMesh(wallAlongXGeometry, wallMat, maxTiles);
    const wallS = new InstancedMesh(wallAlongXGeometry, wallMat, maxTiles);
    const wallE = new InstancedMesh(wallAlongZGeometry, wallMat, maxTiles);
    const wallW = new InstancedMesh(wallAlongZGeometry, wallMat, maxTiles);
    const towers = new InstancedMesh(towerGeometry, towerMat, maxTiles * 4);
    const blocks = new InstancedMesh(blockGeometry, wallMat, MAX_BREACH_BLOCKS);
    const all = [wallN, wallS, wallE, wallW, towers, blocks];
    for (const m of all) {
      m.frustumCulled = false;
      m.count = 0;
      m.castShadow = true;
      m.receiveShadow = true;
    }
    return { wallN, wallS, wallE, wallW, towers, blocks };
  };

  const stone = buildKindMeshes(stoneWallMaterial, stoneTowerMaterial);
  const wood = buildKindMeshes(woodWallMaterial, woodTowerMaterial);
  const titanium = buildKindMeshes(titaniumWallMaterial, titaniumTowerMaterial);
  const thunder = buildKindMeshes(thunderWallMaterial, thunderTowerMaterial);

  scene.add(
    stone.wallN, stone.wallS, stone.wallE, stone.wallW, stone.towers, stone.blocks,
    wood.wallN, wood.wallS, wood.wallE, wood.wallW, wood.towers, wood.blocks,
    titanium.wallN, titanium.wallS, titanium.wallE, titanium.wallW, titanium.towers, titanium.blocks,
    thunder.wallN, thunder.wallS, thunder.wallE, thunder.wallW, thunder.towers, thunder.blocks
  );

  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const euler = new Euler();
  /** A breach block (or fallen tower top) at its tile-local transform. */
  const composeBlock = (worldX: number, worldZ: number, surfaceY: number, b: BreachBlock): Matrix4 =>
    matrix.compose(position.set(worldX + b.x, surfaceY + b.y, worldZ + b.z), rotation.setFromEuler(euler.set(b.tilt, b.yaw, 0, "YXZ")), scale.set(b.sx, b.sy, b.sz));

  /** One tier's pieces, default or skinned: only their instance transforms and counts are written here. */
  type KindMeshes = Record<"wallN" | "wallS" | "wallE" | "wallW" | "towers" | "blocks", InstancedMesh>;
  type Counters = { wallN: number; wallS: number; wallE: number; wallW: number; towers: number; blocks: number };
  const emptyCounters = (): Counters => ({ wallN: 0, wallS: 0, wallE: 0, wallW: 0, towers: 0, blocks: 0 });
  const stoneCounters = emptyCounters();
  const woodCounters = emptyCounters();
  const titaniumCounters = emptyCounters();
  const thunderCounters = emptyCounters();

  const skinned = createFortSkinLayer(
    scene,
    { wallLength: WALL_LENGTH, wallHeight: WALL_HEIGHT, wallThickness: WALL_THICKNESS, towerSide: TOWER_SIDE, towerHeight: TOWER_HEIGHT },
    blockGeometry,
    { tiles: maxTiles, blocks: MAX_BREACH_BLOCKS },
    buildingEnvironmentTexture,
    emptyCounters
  );

  const clear = (): void => {
    posts.clear();
    for (const counters of [stoneCounters, woodCounters, titaniumCounters, thunderCounters]) Object.assign(counters, emptyCounters());
    for (const entry of skinned.entries()) Object.assign(entry.counters, emptyCounters());
    siegeMachine.clear();
    presentation.clear();
  };

  const addFortPieces = (
    meshes: KindMeshes,
    counters: Counters,
    worldX: number,
    worldZ: number,
    surfaceY: number,
    skipDirs: ReadonlySet<DirectionKey>,
    heightFraction = 1,
    breach?: FortBreachLayout
  ): void => {
    const directions: DirectionKey[] = ["N", "E", "S", "W"];
    for (const dir of directions) {
      if (skipDirs.has(dir)) continue;
      const off = wallOffsetFor(dir);
      const mesh = dir === "N" ? meshes.wallN : dir === "S" ? meshes.wallS : dir === "E" ? meshes.wallE : meshes.wallW;
      const counterKey = dir === "N" ? "wallN" : dir === "S" ? "wallS" : dir === "E" ? "wallE" : "wallW";
      if (counters[counterKey] >= maxTiles) continue;
      if (breach?.direction === dir) {
        // The smashed wall: its two broken stubs, cut from the same wall piece.
        for (const stub of breach.stubs) {
          if (counters[counterKey] >= maxTiles) break;
          const lengthScale = stub.length / WALL_LENGTH;
          matrix.makeScale(dir === "N" || dir === "S" ? lengthScale : 1, stub.heightFraction, dir === "E" || dir === "W" ? lengthScale : 1)
            .setPosition(worldX + stub.x, surfaceY + WALL_Y * stub.heightFraction, worldZ + stub.z);
          mesh.setMatrixAt(counters[counterKey], matrix);
          counters[counterKey] += 1;
        }
        continue;
      }
      // Under construction the wall rises: scaled from its base, not floating at full height.
      matrix.makeScale(1, heightFraction, 1).setPosition(worldX + off.dx, surfaceY + WALL_Y * heightFraction, worldZ + off.dz);
      mesh.setMatrixAt(counters[counterKey], matrix);
      counters[counterKey] += 1;
    }

    const cornerOffsets: Array<{ dx: number; dz: number }> = [
      { dx: -TOWER_OFFSET, dz: -TOWER_OFFSET },
      { dx: TOWER_OFFSET, dz: -TOWER_OFFSET },
      { dx: -TOWER_OFFSET, dz: TOWER_OFFSET },
      { dx: TOWER_OFFSET, dz: TOWER_OFFSET }
    ];
    cornerOffsets.forEach((corner, index) => {
      if (counters.towers >= maxTiles * 4) return;
      const towerFraction = breach?.snappedCorner === index ? heightFraction * breach.stumpFraction : heightFraction;
      matrix.makeScale(1, towerFraction, 1).setPosition(worldX + corner.dx, surfaceY + TOWER_Y * towerFraction, worldZ + corner.dz);
      meshes.towers.setMatrixAt(counters.towers, matrix);
      counters.towers += 1;
    });
    if (!breach) return;
    // The snapped tower's top lies inside the walls; its stone and the wall's lie round the gap.
    if (counters.towers < maxTiles * 4) {
      meshes.towers.setMatrixAt(counters.towers, composeBlock(worldX, worldZ, surfaceY, breach.fallenTop));
      counters.towers += 1;
    }
    for (const block of breach.blocks) {
      if (counters.blocks >= MAX_BREACH_BLOCKS) break;
      meshes.blocks.setMatrixAt(counters.blocks, composeBlock(worldX, worldZ, surfaceY, block));
      counters.blocks += 1;
    }
  };

  const addInstance = (
    worldX: number,
    worldZ: number,
    surfaceY: number,
    kind: FortificationOverlayKind,
    opening: FortificationOpening,
    wx?: number,
    wy?: number,
    facingRad?: number,
    construction?: FortConstruction,
    frozen = false,
    breachSeed?: number,
    skin: BuildingSkin = "default"
  ): FortBreachLayout | undefined => {
    const skipDirs = OPEN_DIRECTIONS[opening];
    const heightFraction = construction && !construction.keepStanding ? construction.site.visibleBands / CONSTRUCTION_PHASES : 1;
    const isFortTier = kind === "FORT" || kind === "TITANIUM_BASTION" || kind === "THUNDER_BASTION" || kind === "PALISADE";
    if (construction && isFortTier) presentation.addSite(worldX, worldZ, surfaceY, construction.site, TOWER_HEIGHT, FORT_CONSTRUCTION_LAYOUT);
    const breach = isFortTier && breachSeed !== undefined && !construction ? fortBreachLayout(BREACH_DIMENSIONS, breachSeed, skipDirs) : undefined;
    if (skin !== "default" && kind !== "SIEGE_BATTERY" && isFortTier) {
      const entry = skinned.entryFor(skin, kind);
      addFortPieces(entry.meshes, entry.counters, worldX, worldZ, surfaceY, skipDirs, heightFraction, breach);
    } else if (kind === "FORT") {
      addFortPieces(stone, stoneCounters, worldX, worldZ, surfaceY, skipDirs, heightFraction, breach);
    } else if (kind === "TITANIUM_BASTION") {
      addFortPieces(titanium, titaniumCounters, worldX, worldZ, surfaceY, skipDirs, heightFraction, breach);
    } else if (kind === "THUNDER_BASTION") {
      addFortPieces(thunder, thunderCounters, worldX, worldZ, surfaceY, skipDirs, heightFraction, breach);
    } else if (kind === "PALISADE") {
      addFortPieces(wood, woodCounters, worldX, worldZ, surfaceY, skipDirs, heightFraction, breach);
    } else if (kind === "SIEGE_BATTERY") {
      siegeMachine.addInstance(worldX, worldZ, surfaceY, wx ?? 0, wy ?? 0, facingRad ?? 0, frozen);
    }
    return breach;
  };

  const commitKind = (meshes: KindMeshes, counters: Counters): void => {
    meshes.wallN.count = counters.wallN;
    meshes.wallS.count = counters.wallS;
    meshes.wallE.count = counters.wallE;
    meshes.wallW.count = counters.wallW;
    meshes.towers.count = counters.towers;
    meshes.blocks.count = counters.blocks;
    meshes.blocks.instanceMatrix.clearUpdateRanges();
    meshes.blocks.instanceMatrix.addUpdateRange(0, counters.blocks * 16);
    meshes.blocks.instanceMatrix.needsUpdate = true;
    meshes.wallN.instanceMatrix.clearUpdateRanges();
    meshes.wallN.instanceMatrix.addUpdateRange(0, meshes.wallN.count * 16);
    meshes.wallN.instanceMatrix.needsUpdate = true;
    meshes.wallS.instanceMatrix.clearUpdateRanges();
    meshes.wallS.instanceMatrix.addUpdateRange(0, meshes.wallS.count * 16);
    meshes.wallS.instanceMatrix.needsUpdate = true;
    meshes.wallE.instanceMatrix.clearUpdateRanges();
    meshes.wallE.instanceMatrix.addUpdateRange(0, meshes.wallE.count * 16);
    meshes.wallE.instanceMatrix.needsUpdate = true;
    meshes.wallW.instanceMatrix.clearUpdateRanges();
    meshes.wallW.instanceMatrix.addUpdateRange(0, meshes.wallW.count * 16);
    meshes.wallW.instanceMatrix.needsUpdate = true;
    meshes.towers.instanceMatrix.clearUpdateRanges();
    meshes.towers.instanceMatrix.addUpdateRange(0, meshes.towers.count * 16);
    meshes.towers.instanceMatrix.needsUpdate = true;
  };

  const commit = (): void => {
    posts.commit();
    commitKind(stone, stoneCounters);
    commitKind(wood, woodCounters);
    commitKind(titanium, titaniumCounters);
    commitKind(thunder, thunderCounters);
    for (const entry of skinned.entries()) commitKind(entry.meshes, entry.counters);
    skinned.syncVisibility();
    siegeMachine.commit();
    presentation.commit();
  };

  const dispose = (): void => {
    posts.dispose();
    scene.remove(
      stone.wallN, stone.wallS, stone.wallE, stone.wallW, stone.towers, stone.blocks,
      wood.wallN, wood.wallS, wood.wallE, wood.wallW, wood.towers, wood.blocks,
      titanium.wallN, titanium.wallS, titanium.wallE, titanium.wallW, titanium.towers, titanium.blocks,
      thunder.wallN, thunder.wallS, thunder.wallE, thunder.wallW, thunder.towers, thunder.blocks
    );
    siegeMachine.dispose();
    presentation.dispose();
    skinned.dispose();
    wallAlongXGeometry.dispose();
    wallAlongZGeometry.dispose();
    towerGeometry.dispose();
    blockGeometry.dispose();
    stoneWallMaterial.dispose();
    stoneTowerMaterial.dispose();
    woodWallMaterial.dispose();
    woodTowerMaterial.dispose();
    titaniumWallMaterial.dispose();
    titaniumTowerMaterial.dispose();
    thunderWallMaterial.dispose();
    thunderTowerMaterial.dispose();
  };

  const tick = (nowMs: number, siegeFire?: SiegeFireSource): void => {
    siegeMachine.tick(nowMs, siegeFire);
    presentation.update(nowMs);
  };

  return { posts, clear, addInstance, constructionBoundaryPassed: presentation.boundaryPassed, commit, tick, dispose };
};
