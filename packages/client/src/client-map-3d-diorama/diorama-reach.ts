// The reach border in the Diorama slice, drawn by the game's own Aether
// Survey Line (client-map-3d-aether-survey-line): brass pylons joined by a
// thin glowing line, the viewer's own brighter than a rival's. Reach is where
// an empire may expand, territory is what it holds, and the two borders often
// run close together, so the slice shows both to judge them side by side.
//
// The slice has no server, so reach here is a stand-in: land within
// REACH_RADIUS tiles of an empire's town, dock, AFC or beacon, each tile going
// to the nearest such building.

import type { Scene } from "three";
import { createReachOverlay3D } from "../client-map-3d-aether-survey-line/client-map-3d-aether-survey-line.js";
import { samplePerimeterPylons, traceReachBoundaryEdgeLoops } from "../client-reach-overlay/client-reach-overlay.js";
import { dioramaHeightAt } from "./diorama-height.js";
import { DIORAMA_OWNER_COLORS, DIORAMA_PLAYER_OWNER, DIORAMA_SLICE_SIZE, dioramaBuildings, dioramaOwnershipAt, dioramaTileKindAt, dioramaUnexploredDepth } from "./diorama-slice-map.js";

export type DioramaReach = { readonly update: (nowMs: number) => void; readonly dispose: () => void };

const REACH_RADIUS = 5.2;
const RISE = 0.02;

/** Owner whose reach a tile lies in, or 0. */
export const dioramaReachOwnerAt = (tileX: number, tileZ: number): number => {
  const kind = dioramaTileKindAt(tileX, tileZ);
  if (kind === "SEA" || kind === "MOUNTAIN") return 0;
  let best = REACH_RADIUS;
  let owner = 0;
  for (const building of dioramaBuildings()) {
    const distance = Math.hypot(tileX - building.x, tileZ - building.z);
    if (distance < best) {
      best = distance;
      owner = building.owner;
    }
  }
  return owner;
};

/** Owner a tile is shown as belonging to when all land in reach counts as owned (owner trial, 2026-12-15): what is held, else whose reach it lies in; never unexplored land. */
export const dioramaHeldOrReachOwnerAt = (tileX: number, tileZ: number): number => {
  if (tileX < 0 || tileZ < 0 || tileX >= DIORAMA_SLICE_SIZE || tileZ >= DIORAMA_SLICE_SIZE) return 0;
  const held = dioramaOwnershipAt(tileX, tileZ);
  if (held.state !== 0) return held.owner;
  return dioramaUnexploredDepth(tileX + 0.5, tileZ + 0.5) > -0.6 ? 0 : dioramaReachOwnerAt(tileX, tileZ);
};

const identity = (value: number): number => value;
const keyFor = (x: number, y: number): string => `${x},${y}`;

export const createDioramaReach = (scene: Scene): DioramaReach => {
  const overlay = createReachOverlay3D(scene, DIORAMA_SLICE_SIZE * DIORAMA_SLICE_SIZE);
  const owners = new Map<number, Set<string>>();
  for (let z = 0; z < DIORAMA_SLICE_SIZE; z += 1) {
    for (let x = 0; x < DIORAMA_SLICE_SIZE; x += 1) {
      const owner = dioramaReachOwnerAt(x, z);
      if (owner === 0) continue;
      const set = owners.get(owner) ?? new Set<string>();
      set.add(keyFor(x, z));
      owners.set(owner, set);
    }
  }
  const borders = [...owners].map(([owner, reach]) => ({ owner, ...samplePerimeterPylons(traceReachBoundaryEdgeLoops(reach, { keyFor, wrapX: identity, wrapY: identity })) }));
  // As in the game, nothing is drawn on a corner the viewer has not explored.
  const seen = (x: number, z: number): boolean => dioramaUnexploredDepth(x, z) < -0.2;
  const y = (x: number, z: number): number => dioramaHeightAt(x, z) + RISE;
  const draw = (nowMs: number): void => {
    overlay.clearPylons();
    for (const border of borders) {
      const color = DIORAMA_OWNER_COLORS[border.owner] ?? "#ffffff";
      const emphasis = border.owner === DIORAMA_PLAYER_OWNER ? "own" : "rival";
      for (const loop of border.pylons) for (const p of loop) if (seen(p.x, p.y)) overlay.addPylon(p.x, p.y, y(p.x, p.y), 1, nowMs, color, 1, 1, emphasis);
      for (const loop of border.segments) {
        for (const s of loop) {
          if (!seen(s.from.x, s.from.y) || !seen(s.to.x, s.to.y)) continue;
          overlay.addLineSegment(s.from.x, s.from.y, y(s.from.x, s.from.y), s.to.x, s.to.y, y(s.to.x, s.to.y), color, 1, 1, 1, emphasis);
        }
      }
    }
    overlay.commitPylons();
  };
  draw(0);
  return {
    update: (nowMs) => {
      draw(nowMs);
      overlay.update(nowMs);
    },
    dispose: overlay.dispose
  };
};
