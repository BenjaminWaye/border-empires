// A march goes through friendly land. An army on its own House's tile found no step toward its target when an ally's land
// lay across the whole way: that land can't be attacked, and a flag only searched through it once it stood on it. The
// march card had promised 65 seconds, and the army never left (six-player playtest 2027-01-02, pt-predator, right after
// the House in the way had sworn them fealty). With nothing else to do, the army now walks its House's and its allies'
// land, a tile at a time at marching pace, to the spot nearest its target, and the march goes on from there.
import type { DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_MARCH_MS_PER_TILE, regimentsEnabled } from "@border-empires/shared";
import { isSimulationMusterGround } from "../muster-allied-ground/muster-allied-ground.js";
import type { MusterTickInput } from "../runtime-muster-tick/runtime-muster-tick.js";
import { simulationTileKey } from "../seed-state/seed-state.js";
import { coordsInChebyshevRadius } from "../territory-automation/territory-automation.js";
import { announceFlagMoved, regimentsFollowFlag, withoutSearchStatus } from "./regiment-march-move.js";

/** Steps a crossing may take beyond the straight way, to walk round a lake or a flag that stands there. */
const CROSSING_SLACK = 4;
/** Tiles one search looks at: it runs only while a march has nothing else to do. */
const CROSSING_MAX_TILES = 2_000;

let steps = 0;

type Ground = Pick<MusterTickInput, "tiles" | "players">;

/** The next tile on the way to the friendly tile nearest the target, or undefined when the army stands on it already. */
export const nextFriendlyStep = (input: Ground, flag: DomainTileState, playerId: string, distanceToTarget: (x: number, y: number) => number): DomainTileState | undefined => {
  const player = input.players.get(playerId);
  if (!player) return undefined;
  const start = distanceToTarget(flag.x, flag.y);
  const seen = new Set<string>([simulationTileKey(flag.x, flag.y)]);
  const queue: { tile: DomainTileState; hops: number; first: DomainTileState | undefined }[] = [{ tile: flag, hops: 0, first: undefined }];
  let best: { first: DomainTileState; distance: number } | undefined;
  for (let head = 0; head < queue.length && queue.length < CROSSING_MAX_TILES; head += 1) {
    const { tile, hops, first } = queue[head]!;
    for (const { x, y } of coordsInChebyshevRadius(tile.x, tile.y, 1)) {
      const key = simulationTileKey(x, y);
      if (seen.has(key)) continue;
      seen.add(key);
      const next = input.tiles.get(key);
      if (!next?.ownerId || next.terrain !== "LAND" || next.muster || (next.ownerId !== playerId && !player.allies.has(next.ownerId))) continue;
      const distance = distanceToTarget(x, y);
      if (hops + 1 + distance > start + CROSSING_SLACK) continue;
      const from = first ?? next;
      queue.push({ tile: next, hops: hops + 1, first: from });
      if (distance < (best?.distance ?? start) && isSimulationMusterGround(input.tiles, player, next)) best = { first: from, distance };
    }
  }
  return best && isSimulationMusterGround(input.tiles, player, best.first) ? best.first : undefined;
};

/** One step of an army through friendly land. False when it has none to take; the march then says what it waits for. */
export const crossFriendlyLand = (input: MusterTickInput, flag: DomainTileState, playerId: string, distanceToTarget: (x: number, y: number) => number): boolean => {
  const muster = flag.muster;
  const player = input.players.get(playerId);
  if (!regimentsEnabled() || !player || player.isAi !== false || muster?.mode !== "MARCH" || !muster.regiments?.length) return false;
  // A House that became a friend during the march is no place to walk into.
  const target = input.tiles.get(simulationTileKey(muster.targetX!, muster.targetY!));
  if (target?.ownerId && (target.ownerId === playerId || player.allies.has(target.ownerId))) return false;
  const to = nextFriendlyStep(input, flag, playerId, distanceToTarget);
  if (!to) return false;
  const left: DomainTileState = { ...flag, muster: undefined };
  const nextActionAt = input.nowMs + REGIMENT_MARCH_MS_PER_TILE;
  const reached: DomainTileState = { ...to, muster: { ...withoutSearchStatus(muster), movedFrom: { x: flag.x, y: flag.y, at: input.nowMs }, regroupUntil: undefined, nextActionAt, updatedAt: input.nowMs } };
  const fromKey = simulationTileKey(flag.x, flag.y);
  const toKey = simulationTileKey(to.x, to.y);
  const commandId = `muster-crossing:${playerId}:${toKey}:${input.nowMs}`;
  regimentsFollowFlag(player, flag, to);
  input.advanceCooldowns.delete(fromKey);
  input.advanceCooldowns.set(toKey, nextActionAt);
  input.replaceTileState(fromKey, left, commandId);
  input.replaceTileState(toKey, reached, commandId);
  announceFlagMoved(input, playerId, reached, left, commandId, input.nowMs);
  steps += 1;
  return true;
};

export const renderFriendlyCrossingPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_friendly_crossing_steps_total counter",
  `sim_regiment_friendly_crossing_steps_total ${steps}`
];
