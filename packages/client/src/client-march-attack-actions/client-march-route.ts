// Real route lengths for a March Attack: a breadth-first flood out from the
// target, the client's mirror of the server's buildTerrainDistanceField
// (apps/simulation/src/runtime-muster-tick/muster-march-pathfinding.ts). It
// steps to the 8 surrounding tiles over land, plus one-step dock links and
// the player's live aether bridges, so an origin across a strait is measured
// through the crossing -- or left out when nothing crosses -- instead of by
// straight-line distance over the sea.
//
// A tile the client has no data for is judged by the season's seeded terrain
// (terrainAt, the same lookup the map draws unexplored ground with): the
// server routes against the real map, where unexplored sea is still sea.
// Counting every unknown tile as land let the flood slip round a strait
// through unscouted ocean, so a beach across water was offered at 100% and
// the march stopped with "No land route" after Go (Playtest Run 7, Day 15).
// Only seeded sea blocks an unknown tile: mountains can be cleared at runtime
// (REMOVE_MOUNTAIN, an AFC landing footprint), so a seeded mountain in fog may
// be open ground on the server. Before a world seed is set (unit tests)
// unknown tiles stay passable.

import { MUSTER_MARCH_MAX_ROUTE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, isSeaTerrain, terrainAt, worldSeedWasSet } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

export type MarchRouteState = Pick<ClientState, "me" | "tiles" | "dockPairs" | "activeAetherBridges">;

const wrap = (value: number, size: number): number => ((value % size) + size) % size;
const keyOf = (x: number, y: number): string => `${x},${y}`;

const crossingLinks = (state: MarchRouteState, nowMs: number): Map<string, string[]> => {
  const links = new Map<string, string[]>();
  const add = (from: string, to: string): void => {
    const list = links.get(from);
    if (list) list.push(to);
    else links.set(from, [to]);
  };
  const link = (a: string, b: string): void => {
    add(a, b);
    add(b, a);
  };
  for (const pair of state.dockPairs) link(keyOf(pair.ax, pair.ay), keyOf(pair.bx, pair.by));
  for (const bridge of state.activeAetherBridges) {
    if (bridge.ownerId === state.me && bridge.endsAt > nowMs) link(keyOf(bridge.from.x, bridge.from.y), keyOf(bridge.to.x, bridge.to.y));
  }
  return links;
};

export type MarchRouteVisitor = {
  /** Called once per tile the flood reaches, in nondecreasing step order. */
  reached: (key: string, steps: number) => void;
  /** Once this returns a step count, the flood finishes that level and stops. */
  doneAtSteps: () => number | undefined;
};

/**
 * Route steps from (target.x, target.y) to every tile reachable within
 * `maxSteps` (default MUSTER_MARCH_MAX_ROUTE_STEPS), keyed "x,y". A tile
 * missing from the result has no march route to the target in range. With a
 * `visitor`, the flood stops early once the caller has seen enough -- it runs
 * on every re-render of an open tile menu, so it shouldn't flood the whole
 * square when the nearest origins are a few steps away.
 */
export const marchRouteStepsFromTarget = (
  state: MarchRouteState,
  target: { x: number; y: number },
  nowMs = Date.now(),
  maxSteps = MUSTER_MARCH_MAX_ROUTE_STEPS,
  visitor?: MarchRouteVisitor
): Map<string, number> => {
  const links = crossingLinks(state, nowMs);
  const seeded = worldSeedWasSet();
  const steps = new Map<string, number>([[keyOf(target.x, target.y), 0]]);
  const queue: Array<{ x: number; y: number; steps: number }> = [{ x: target.x, y: target.y, steps: 0 }];
  const visit = (x: number, y: number, nextSteps: number): void => {
    const key = keyOf(x, y);
    if (steps.has(key)) return;
    const known = state.tiles.get(key)?.terrain;
    if (known !== undefined ? known !== "LAND" : seeded && isSeaTerrain(terrainAt(x, y))) return;
    steps.set(key, nextSteps);
    visitor?.reached(key, nextSteps);
    if (nextSteps < maxSteps) queue.push({ x, y, steps: nextSteps });
  };
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]!;
    // Every tile at the done level was added while expanding the level
    // before it, so stop at the first node of that level.
    const doneAt = visitor?.doneAtSteps();
    if (doneAt !== undefined && current.steps >= doneAt) break;
    const nextSteps = current.steps + 1;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (dx !== 0 || dy !== 0) visit(wrap(current.x + dx, WORLD_WIDTH), wrap(current.y + dy, WORLD_HEIGHT), nextSteps);
      }
    }
    for (const linked of links.get(keyOf(current.x, current.y)) ?? []) {
      const [lx, ly] = linked.split(",").map(Number);
      visit(lx!, ly!, nextSteps);
    }
  }
  return steps;
};

const wrappedDelta = (from: number, to: number, size: number): number => {
  const raw = wrap(to - from, size);
  return raw > size / 2 ? raw - size : raw;
};

/**
 * The tiles a march walks from `origin` to `target`, the target included: each step the neighbour (or crossing) one
 * step closer, the one nearest the straight line when several are, as the server traces it (traceMarchPath,
 * muster-march-path-band.ts). Undefined when no land route exists within the march cap.
 */
export const marchRoutePath = (state: MarchRouteState, origin: { x: number; y: number }, target: { x: number; y: number }, nowMs = Date.now()): Array<{ x: number; y: number }> | undefined => {
  const from = { x: wrap(origin.x, WORLD_WIDTH), y: wrap(origin.y, WORLD_HEIGHT) };
  const originKey = keyOf(from.x, from.y);
  let doneAt: number | undefined;
  const steps = marchRouteStepsFromTarget(state, target, nowMs, MUSTER_MARCH_MAX_ROUTE_STEPS + 2, {
    reached: (key, reachedSteps) => {
      if (key === originKey) doneAt = reachedSteps;
    },
    doneAtSteps: () => doneAt
  });
  let left = steps.get(originKey);
  if (left === undefined) return undefined;
  const links = crossingLinks(state, nowMs);
  const lineX = wrappedDelta(from.x, target.x, WORLD_WIDTH);
  const lineY = wrappedDelta(from.y, target.y, WORLD_HEIGHT);
  const offLine = (x: number, y: number): number => Math.abs(wrappedDelta(from.x, x, WORLD_WIDTH) * lineY - wrappedDelta(from.y, y, WORLD_HEIGHT) * lineX);
  const path: Array<{ x: number; y: number }> = [];
  let at = from;
  while (left > 0) {
    const around: Array<{ x: number; y: number }> = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (dx || dy) around.push({ x: wrap(at.x + dx, WORLD_WIDTH), y: wrap(at.y + dy, WORLD_HEIGHT) });
    for (const linked of links.get(keyOf(at.x, at.y)) ?? []) {
      const [x, y] = linked.split(",").map(Number);
      around.push({ x: x!, y: y! });
    }
    const closer = around.filter((p) => steps.get(keyOf(p.x, p.y)) === left! - 1);
    const next = closer.reduce<{ x: number; y: number } | undefined>((best, p) => (!best || offLine(p.x, p.y) < offLine(best.x, best.y) ? p : best), undefined);
    if (!next) return undefined;
    path.push(next);
    at = next;
    left -= 1;
  }
  return path;
};
