// Main-thread side of AI regiment training and sending (docs/standing-regiments-plan.md §11):
// what the AI planner worker needs to know about an AI House's regiments,
// attached to its planner player view only while regiments are on. The worker
// has no player.regiments and no flag regiments, so it can't check a home's
// room the way TRAIN_REGIMENT does (regiments-runtime.ts); this mirrors that
// check. Bounded: the House's towns and AFCs (tens), its regiments
// (REGIMENT_PLAYER_MAX) and its flags (MUSTER_MAX_TILES).
import { REGIMENT_SIZE, homedRegimentCount, regimentHomeAt, regimentsAtTown, type FlagRegiment, type RegimentHomeTile, type RegimentState } from "@border-empires/shared";

import { countAiRegimentHomeViewTruncated } from "../metrics/metrics-ai-regiments.js";

/** A town or AFC of the House that can train: its capacity and how many regiments call it home (training, waiting, marching or on a flag). */
export type PlannerRegimentHome = {
  x: number;
  y: number;
  capacity: number;
  count: number;
  /** Regiments waiting there now, worn ones included. */
  waiting: number;
  /** Ids of the waiting ones at full strength. */
  ready: string[];
};

export type PlannerRegimentDefence = {
  /** Homes that can train (capacity > 0, active AFCs only), at most AI_REGIMENT_HOME_VIEW_MAX. */
  homes: PlannerRegimentHome[];
  /** Every regiment of the House, flags included: TRAIN_REGIMENT rejects at REGIMENT_PLAYER_MAX. */
  total: number;
  /** Regiments still training: the AI orders one at a time. */
  training: number;
  /** Its flags with fewer than AI_FLAG_REGIMENTS, or short of what a battle against regiments takes, with none on the way (ai-regiment-send-planner.ts). */
  flagsWaiting: Array<{ x: number; y: number }>;
};

/** Same cap as the town-economy view (ai-planner.md): bounds the worker's border scan. */
export const AI_REGIMENT_HOME_VIEW_MAX = 64;

/**
 * Regiments an AI House keeps on each flag. Six-player playtest round 7 (2026-12-31): its flags stood empty, so taking one
 * was a walkover ("make enemy flags hold real regiments").
 */
export const AI_FLAG_REGIMENTS = 2;

type HomeViewTile = RegimentHomeTile & { muster?: { ownerId: string; regiments?: readonly FlagRegiment[] | undefined; insufficientManpower?: boolean | undefined; regimentWait?: unknown } | null | undefined };

export const regimentDefenceForPlannerView = (input: {
  playerId: string;
  regiments: readonly RegimentState[] | undefined;
  townTileKeys: Iterable<string>;
  afcTileKeys: Iterable<string>;
  flagTileKeys: Iterable<string> | undefined;
  tiles: ReadonlyMap<string, HomeViewTile>;
}): PlannerRegimentDefence => {
  const onFlags: FlagRegiment[] = [];
  const flagsWaiting: PlannerRegimentDefence["flagsWaiting"] = [];
  for (const key of input.flagTileKeys ?? []) {
    const muster = input.tiles.get(key)?.muster;
    if (muster?.ownerId !== input.playerId) continue;
    if (muster.regiments) onFlags.push(...muster.regiments);
    const [x, y] = key.split(",").map(Number);
    if (x === undefined || y === undefined) continue;
    const short = muster.insufficientManpower === true && Boolean(muster.regimentWait);
    if (!short && (muster.regiments?.length ?? 0) >= AI_FLAG_REGIMENTS) continue;
    if (!(input.regiments ?? []).some((regiment) => regiment.status === "MARCHING" && regiment.targetX === x && regiment.targetY === y)) flagsWaiting.push({ x, y });
  }
  const homes: PlannerRegimentHome[] = [];
  let truncated = false;
  const addHome = (key: string): void => {
    const tile = input.tiles.get(key);
    const home = regimentHomeAt(tile, input.playerId);
    if (!home || home.capacity <= 0 || !home.active) return;
    if (homes.length >= AI_REGIMENT_HOME_VIEW_MAX) {
      truncated = true;
      return;
    }
    const [x, y] = key.split(",").map(Number);
    if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const waiting = regimentsAtTown(input.regiments, x, y).filter((regiment) => regiment.status === "STATIONED");
    homes.push({
      x,
      y,
      capacity: home.capacity,
      count: homedRegimentCount(input.regiments, onFlags, x, y),
      waiting: waiting.length,
      ready: waiting.filter((regiment) => regiment.size >= REGIMENT_SIZE).map((regiment) => regiment.id)
    });
  };
  // AFCs first: they hold 6 to a town's 1-4, so the cap never drops one.
  for (const key of input.afcTileKeys) addHome(key);
  for (const key of input.townTileKeys) addHome(key);
  if (truncated) countAiRegimentHomeViewTruncated();
  const regiments = input.regiments ?? [];
  return {
    homes,
    total: regiments.length + onFlags.length,
    training: regiments.filter((regiment) => regiment.status === "TRAINING").length,
    flagsWaiting
  };
};
