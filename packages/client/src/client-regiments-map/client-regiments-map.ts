import { WORLD_HEIGHT, WORLD_WIDTH, type RegimentBattleReport, type RegimentState } from "@border-empires/shared";

// What the map draws of the House's own standing regiments (players: "my army is a line of text"): each
// marching column on its road from home to its flag, and a crossed-swords marker where a battle was just
// fought. Pure: the 2D canvas (client-regiments-map-canvas.ts) and the true-3D marching company
// (client-map-3d-muster-transit-sync.ts) both read these. All times are on the server clock
// (Date.now() + clientRegiments().clockOffsetMs), like the REGIMENTS push's own deadlines.

/** How long a battle's marker stays on its tile after the fight. */
export const REGIMENT_BATTLE_MARKER_MS = 120_000;
/** A report stamped a little ahead of this client's server-clock estimate is still shown. */
const BATTLE_CLOCK_SKEW_MS = 10_000;
/** Regiments on the same road whose arrivals are this close walk as one column. */
const COLUMN_ARRIVAL_GAP_MS = 5_000;

export type RegimentMarchColumn = {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /**
   * Fractional tile position, unwrapped from (fromX, fromY): a road over the world seam stays continuous.
   * A regiment walking home starts at the flag it left (`fromX/fromY` on the push); an older push without it
   * shows it at home.
   */
  x: number;
  y: number;
  /** The flag, unwrapped the same way as x/y. */
  endX: number;
  endY: number;
  /** Unit direction of travel (0, 0 when standing). */
  dirX: number;
  dirY: number;
  /** 0..1 along the road. */
  progress: number;
  count: number;
  strength: number;
  /** Until the last regiment of the column arrives. */
  etaMs: number;
  returning: boolean;
  /** A march home whose start the push didn't say: shown as a label at home, with no road or figures. */
  standing: boolean;
  /** Server clock. */
  departedAt: number;
  arrivesAt: number;
};

// Shortest signed step from a to b on a wrapping axis.
const wrapDelta = (from: number, to: number, size: number): number => {
  let delta = (to - from) % size;
  if (delta > size / 2) delta -= size;
  if (delta < -size / 2) delta += size;
  return delta;
};

type Marching = RegimentState & { targetX: number; targetY: number; departedAt: number; arrivesAt: number };

const isMarching = (regiment: RegimentState, serverNowMs: number): regiment is Marching =>
  regiment.status === "MARCHING" &&
  regiment.targetX !== undefined &&
  regiment.targetY !== undefined &&
  regiment.departedAt !== undefined &&
  regiment.arrivesAt !== undefined &&
  regiment.arrivesAt > serverNowMs;

/** Where a marching regiment is at `serverNowMs` on the straight road from its home to its flag. */
/** Where a march set off: the flag it left when walking home, else its home. */
export const marchStart = (regiment: Pick<RegimentState, "homeX" | "homeY" | "fromX" | "fromY">): { x: number; y: number } =>
  regiment.fromX !== undefined && regiment.fromY !== undefined ? { x: regiment.fromX, y: regiment.fromY } : { x: regiment.homeX, y: regiment.homeY };

export const regimentMarchPosition = (
  regiment: Pick<Marching, "homeX" | "homeY" | "fromX" | "fromY" | "targetX" | "targetY" | "departedAt" | "arrivesAt">,
  serverNowMs: number
): { x: number; y: number; dirX: number; dirY: number; progress: number } => {
  const span = regiment.arrivesAt - regiment.departedAt;
  const progress = span > 0 ? Math.min(1, Math.max(0, (serverNowMs - regiment.departedAt) / span)) : 1;
  const start = marchStart(regiment);
  const dx = wrapDelta(start.x, regiment.targetX, WORLD_WIDTH);
  const dy = wrapDelta(start.y, regiment.targetY, WORLD_HEIGHT);
  const length = Math.hypot(dx, dy);
  return {
    x: start.x + dx * progress,
    y: start.y + dy * progress,
    dirX: length > 0 ? dx / length : 0,
    dirY: length > 0 ? dy / length : 0,
    progress
  };
};

/** The House's marching regiments at `serverNowMs`, grouped into columns that share a road and arrive together. */
export const regimentMarchColumns = (regiments: readonly RegimentState[], serverNowMs: number): RegimentMarchColumn[] => {
  const marching = regiments.filter((regiment) => isMarching(regiment, serverNowMs)) as Marching[];
  marching.sort((a, b) => a.arrivesAt - b.arrivesAt);
  const columns: Array<{ leader: Marching; last: Marching; count: number; strength: number }> = [];
  for (const regiment of marching) {
    const column = columns.find(
      ({ leader, last }) =>
        leader.homeX === regiment.homeX &&
        leader.homeY === regiment.homeY &&
        leader.targetX === regiment.targetX &&
        leader.targetY === regiment.targetY &&
        Boolean(leader.returning) === Boolean(regiment.returning) &&
        regiment.arrivesAt - last.arrivesAt <= COLUMN_ARRIVAL_GAP_MS
    );
    if (column) {
      column.last = regiment;
      column.count += 1;
      column.strength += regiment.size;
    } else {
      columns.push({ leader: regiment, last: regiment, count: 1, strength: regiment.size });
    }
  }
  return columns.map(({ leader, last, count, strength }) => {
    const returning = Boolean(leader.returning) || (leader.targetX === leader.homeX && leader.targetY === leader.homeY);
    const start = marchStart(leader);
    // A march home with no start on the push (an older server) can only be shown standing at home.
    const unknownStart = returning && leader.fromX === undefined;
    const pose = unknownStart
      ? { x: leader.homeX, y: leader.homeY, dirX: 0, dirY: 0, progress: regimentMarchPosition(leader, serverNowMs).progress }
      : regimentMarchPosition(leader, serverNowMs);
    return {
      fromX: start.x,
      fromY: start.y,
      toX: leader.targetX,
      toY: leader.targetY,
      endX: start.x + wrapDelta(start.x, leader.targetX, WORLD_WIDTH),
      endY: start.y + wrapDelta(start.y, leader.targetY, WORLD_HEIGHT),
      ...pose,
      count,
      strength: Math.round(strength),
      etaMs: Math.max(0, last.arrivesAt - serverNowMs),
      returning,
      standing: unknownStart,
      departedAt: leader.departedAt,
      arrivesAt: last.arrivesAt
    };
  });
};

export type ShownRegimentBattle = { battle: RegimentBattleReport; /** 1 just after the fight, falling to 0 as the marker goes. */ fade: number };

/** Battles fought within the last REGIMENT_BATTLE_MARKER_MS, newest first, with how faded each marker is. */
export const shownRegimentBattles = (
  battles: readonly RegimentBattleReport[],
  serverNowMs: number,
  windowMs: number = REGIMENT_BATTLE_MARKER_MS
): ShownRegimentBattle[] =>
  battles
    .filter((battle) => battle.at - serverNowMs <= BATTLE_CLOCK_SKEW_MS && serverNowMs - battle.at < windowMs)
    .sort((a, b) => b.at - a.at)
    .map((battle) => ({ battle, fade: Math.min(1, Math.max(0, 1 - (serverNowMs - battle.at) / windowMs)) }));

/** "2× · 200 · 1m 05s"-style label parts for a column: count only when several share the road. */
export const regimentColumnLabel = (column: Pick<RegimentMarchColumn, "count" | "strength" | "returning">, eta: string): string => {
  const parts = [column.count > 1 ? `${column.count}×` : undefined, column.returning ? "↩" : undefined, String(column.strength), eta];
  return parts.filter((part): part is string => part !== undefined).join(" · ");
};
