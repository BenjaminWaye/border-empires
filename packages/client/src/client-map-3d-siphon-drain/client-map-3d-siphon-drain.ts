import { RENDER_ORDER } from "../client-map-3d-render-order.js";
import { DoubleSide, Group, Mesh, MeshBasicMaterial } from "three";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { WATER_SURFACE_Y } from "../client-map-3d-water-surface.js";
import {
  CURRENT_STEP_TILES,
  CURRENT_TOWER_INSET_TILES,
  SPARK_POINTS,
  SPARKS_PER_TILE,
  currentJag,
  currentPointCount,
  currentPulse,
  flickerPattern,
  hash01,
  sparkLit,
  sparkPoints
} from "../client-siphon-drain/client-siphon-drain-bolts.js";
import { createRibbonWriter } from "./siphon-drain-ribbon.js";

// 3D Siphon drain (docs/game-mechanics.md "Siphon"): electricity on the ground.
//   - Current: from each drained tile a crackling bolt runs along the terrain
//     to the base of the caster's Aether Tower, bright packets flowing towards
//     the tower (the tile's output being pulled in). The tower doesn't need to
//     be in view; the current runs off-screen towards it.
//   - Sparks: short jags skittering across the drained tile's ground.
// Shapes come from client-siphon-drain-bolts.ts (shared with the 2D canvas).
// Fed during the terrain rebuild (client-map-3d-building-instances.ts); the
// flicker and pulses are animated in `tick`, never baked into the rebuild,
// which also runs on camera pans.

const GROUND_LIFT = 0.035;
const MAX_CURRENT_POINTS = 6_000;
const MAX_TILES_WITH_SPARKS = 128;
const HALO_WIDTH = 0.15;
const CORE_WIDTH = 0.04;
// Cyan-white core on a deep teal halo: holds on pale sand and snow as well as grass.
const HALO = [0.02, 0.62, 0.78] as const;
const CORE = [0.86, 1, 1] as const;

export type SiphonDrainGround = { readonly cornerYAt: (cornerX: number, cornerZ: number) => number };

export type SiphonDrainOverlay = {
  readonly group: Group;
  readonly clear: () => void;
  /** A drained tile. `towerKey` ("x,y") is undefined for a legacy timed stamp: sparks, no current. */
  readonly addDrainedTile: (sceneX: number, sceneZ: number, wx: number, wy: number, towerKey: string | undefined) => void;
  readonly commit: () => void;
  readonly tick: (nowMs: number) => void;
  readonly dispose: () => void;
  /** Test hook. */
  readonly debugState: () => { tiles: number; currents: number; indices: number; uploads: number; droppedCurrents: number; droppedStrips: number };
};

type DrainedTile = { sceneX: number; sceneZ: number; wx: number; wy: number; salt: number };
type Current = { start: number; count: number; sideX: number; sideZ: number; salt: number };

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

const parseTowerKey = (key: string): { x: number; y: number } | undefined => {
  const [x, y] = key.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(y) ? { x: x!, y: y! } : undefined;
};

export const createSiphonDrainOverlay = (parent: Group, ground: SiphonDrainGround): SiphonDrainOverlay => {
  const group = new Group();
  group.name = "siphon-drain-overlay";
  parent.add(group);

  const maxRibbonPoints = MAX_CURRENT_POINTS + MAX_TILES_WITH_SPARKS * SPARKS_PER_TILE * SPARK_POINTS;
  const halo = createRibbonWriter(maxRibbonPoints);
  const core = createRibbonWriter(maxRibbonPoints);
  const material = new MeshBasicMaterial({ toneMapped: false, vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide });
  [halo, core].forEach((writer, layer) => {
    const mesh = new Mesh(writer.geometry, material);
    mesh.name = layer === 0 ? "siphon-drain-halo" : "siphon-drain-core";
    mesh.frustumCulled = false;
    mesh.renderOrder = RENDER_ORDER.siphonDrain + layer * 0.01; // above the ground tint, below floating badges
    group.add(mesh);
  });

  // World-float ground height, bilinear over the rendered terrain corners, never under the sea.
  const groundY = (fx: number, fy: number): number => {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const u = fx - x0;
    const v = fy - y0;
    const c = (x: number, y: number): number => ground.cornerYAt(wrap(x, WORLD_WIDTH), wrap(y, WORLD_HEIGHT));
    const y = (c(x0, y0) * (1 - u) + c(x0 + 1, y0) * u) * (1 - v) + (c(x0, y0 + 1) * (1 - u) + c(x0 + 1, y0 + 1) * u) * v;
    return Math.max(WATER_SURFACE_Y + 0.01, y) + GROUND_LIFT;
  };

  const tiles: DrainedTile[] = [];
  const currents: Current[] = [];
  // Committed current centreline points: sceneX, y, sceneZ, distance from the tile.
  const centre = new Float32Array(MAX_CURRENT_POINTS * 4);
  let centrePoints = 0;
  // Currents skipped because the point budget was full (cumulative, for debugging).
  let droppedCurrents = 0;

  const clear = (): void => {
    tiles.length = 0;
    currents.length = 0;
    centrePoints = 0;
  };

  const addDrainedTile = (sceneX: number, sceneZ: number, wx: number, wy: number, towerKey: string | undefined): void => {
    const salt = Math.floor(hash01(wx, wy) * 1000);
    if (tiles.length < MAX_TILES_WITH_SPARKS) tiles.push({ sceneX, sceneZ, wx, wy, salt });
    const tower = towerKey ? parseTowerKey(towerKey) : undefined;
    if (!tower) return;
    const dx = toroidDelta(wx, tower.x, WORLD_WIDTH);
    const dy = toroidDelta(wy, tower.y, WORLD_HEIGHT);
    const length = Math.hypot(dx, dy);
    const runLength = length - CURRENT_TOWER_INSET_TILES;
    if (runLength <= CURRENT_STEP_TILES) return;
    const count = currentPointCount(runLength);
    if (centrePoints + count > MAX_CURRENT_POINTS) {
      droppedCurrents += 1;
      return;
    }
    const start = centrePoints;
    for (let i = 0; i < count; i += 1) {
      const along = (i / (count - 1)) * runLength;
      const t = along / length;
      const o = (start + i) * 4;
      centre[o] = sceneX + dx * t;
      centre[o + 1] = groundY(wx + 0.5 + dx * t, wy + 0.5 + dy * t);
      centre[o + 2] = sceneZ + dy * t;
      centre[o + 3] = along;
    }
    centrePoints += count;
    currents.push({ start, count, sideX: -dy / length, sideZ: dx / length, salt });
  };

  // Geometry is rewritten every tick (the flicker reshapes it), so commit has nothing to upload.
  const commit = (): void => undefined;

  const tick = (nowMs: number): void => {
    halo.begin();
    core.begin();
    for (const current of currents) {
      const pattern = flickerPattern(nowMs, current.salt);
      for (let i = 0; i < current.count; i += 1) {
        const o = (current.start + i) * 4;
        const jag = currentJag(i, current.count, current.salt, pattern);
        const x = centre[o]! + current.sideX * jag;
        const y = centre[o + 1]!;
        const z = centre[o + 2]! + current.sideZ * jag;
        const pulse = currentPulse(centre[o + 3]!, nowMs);
        halo.point(x, y, z, HALO_WIDTH * (0.7 + 0.6 * pulse), HALO[0], HALO[1], HALO[2], 0.55 * pulse);
        core.point(x, y + 0.002, z, CORE_WIDTH * (0.8 + 0.4 * pulse), CORE[0], CORE[1], CORE[2], 0.6 + 0.4 * pulse);
      }
      halo.end();
      core.end();
    }
    for (const tile of tiles) {
      for (let bolt = 0; bolt < SPARKS_PER_TILE; bolt += 1) {
        if (!sparkLit(nowMs, tile.salt, bolt)) continue;
        for (const point of sparkPoints(tile.salt, bolt, nowMs)) {
          const y = groundY(tile.wx + 0.5 + point.x, tile.wy + 0.5 + point.z);
          halo.point(tile.sceneX + point.x, y, tile.sceneZ + point.z, HALO_WIDTH * 0.75, HALO[0], HALO[1], HALO[2], 0.5);
          core.point(tile.sceneX + point.x, y + 0.002, tile.sceneZ + point.z, CORE_WIDTH * 0.85, CORE[0], CORE[1], CORE[2], 0.95);
        }
        halo.end();
        core.end();
      }
    }
    halo.commit();
    core.commit();
  };

  const dispose = (): void => {
    parent.remove(group);
    halo.geometry.dispose();
    core.geometry.dispose();
    material.dispose();
  };

  return {
    group,
    clear,
    addDrainedTile,
    commit,
    tick,
    dispose,
    debugState: () => ({
      tiles: tiles.length,
      currents: currents.length,
      indices: core.geometry.drawRange.count,
      uploads: core.uploads(),
      droppedCurrents,
      droppedStrips: core.droppedStrips()
    })
  };
};
