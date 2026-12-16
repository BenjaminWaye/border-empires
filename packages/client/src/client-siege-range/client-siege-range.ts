import { siegeRangeRadius, WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { siegeStructureBoostsAttacker } from "../client-fortification-overlays/client-fortification-overlays.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

// Always-on outline of the player's own siege range (owner ask 2026-12-15:
// selecting an engine to see its range doesn't work on a phone, because the
// menus cover the map). It is the union of the Chebyshev squares around every
// active, non-dormant Siege Battery / Siege Tower / Dread Tower the player
// owns, each of its own tier's siegeRangeRadius (5 / 6 / 7): the same rule the
// sim's attackerOutpostMult uses.
//
// The style says "offence", not "shield": a thin dashed ember line with small
// arrowheads pointing outward, toward what the engines can hit. The Aether
// Tower shield uses a solid strip and a glow fill instead. No fill here, so
// the outline stays subtle enough to leave on. Drawn by both renderers:
// drawSiegeRangeTile2D below and client-map-3d-siege-range-overlay.ts.

export const SIEGE_RANGE_COLOR = "#ff6a3d";
export const SIEGE_RANGE_ALPHA = 0.72;
/** One arrowhead every this many tiles along a straight stretch of outline. */
export const SIEGE_RANGE_CHEVRON_SPACING = 3;

export type SiegeRangeField = ReadonlySet<string>;
export type SiegeRangeSide = "north" | "east" | "south" | "west";
export type SiegeRangeEdges = Readonly<Record<SiegeRangeSide, boolean>>;

const NO_EDGES: SiegeRangeEdges = { north: false, east: false, south: false, west: false };
const EMPTY_FIELD: SiegeRangeField = new Set();

const wrap = (v: number, size: number): number => ((v % size) + size) % size;
const keyOf = (x: number, y: number): string => `${wrap(x, WORLD_WIDTH)},${wrap(y, WORLD_HEIGHT)}`;

export type SiegeRangeState = Pick<ClientState, "tiles" | "tilesRevision" | "chunkFullCount" | "me"> & Partial<Pick<ClientState, "dormantStructures">>;

// One-entry memo, as for the Aether field (client-aether-tower-protection.ts):
// both renderers ask once per visible tile per frame. chunkFullCount is in the
// key because chunk loads write state.tiles without bumping tilesRevision;
// dormantStructures is replaced (not mutated) on each player update.
let memo: { tiles: ReadonlyMap<string, Tile>; revision: number; chunkCount: number; me: string; dormant: unknown; field: SiegeRangeField } | undefined;

/** Tile keys inside the local player's siege range. */
export const ownSiegeRangeField = (state: SiegeRangeState): SiegeRangeField => {
  const me = state.me;
  if (!me) return EMPTY_FIELD;
  if (memo && memo.tiles === state.tiles && memo.revision === state.tilesRevision && memo.chunkCount === state.chunkFullCount && memo.me === me && memo.dormant === state.dormantStructures) return memo.field;
  const field = new Set<string>();
  for (const tile of state.tiles.values()) {
    if (!siegeStructureBoostsAttacker(tile, me, state.dormantStructures)) continue;
    const radius = siegeRangeRadius(tile.siegeBattery?.variant);
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) field.add(keyOf(tile.x + dx, tile.y + dy));
    }
  }
  memo = { tiles: state.tiles, revision: state.tilesRevision, chunkCount: state.chunkFullCount, me, dormant: state.dormantStructures, field };
  return field;
};

/** The sides of tile (x, y) where the siege range ends. */
export const siegeRangeEdges = (x: number, y: number, field: SiegeRangeField): SiegeRangeEdges => {
  if (field.size === 0 || !field.has(keyOf(x, y))) return NO_EDGES;
  return {
    north: !field.has(keyOf(x, y - 1)),
    east: !field.has(keyOf(x + 1, y)),
    south: !field.has(keyOf(x, y + 1)),
    west: !field.has(keyOf(x - 1, y))
  };
};

/** Whether this edge carries an outward arrowhead: every SIEGE_RANGE_CHEVRON_SPACING tiles along a straight run. */
export const siegeRangeChevronAt = (x: number, y: number, side: SiegeRangeSide): boolean =>
  wrap(side === "north" || side === "south" ? x : y, SIEGE_RANGE_CHEVRON_SPACING) === 1;

/** Unit vector (in tile/screen axes, +y south) pointing out of the range across `side`. */
export const SIEGE_RANGE_OUTWARD: Readonly<Record<SiegeRangeSide, { readonly dx: number; readonly dy: number }>> = {
  north: { dx: 0, dy: -1 },
  east: { dx: 1, dy: 0 },
  south: { dx: 0, dy: 1 },
  west: { dx: -1, dy: 0 }
};

export const SIEGE_RANGE_SIDES: ReadonlyArray<SiegeRangeSide> = ["north", "east", "south", "west"];

/**
 * 2D renderer: dashed ember line along each side of a tile where the siege
 * range ends, plus an open arrowhead just outside it on every third tile.
 * Two dashes per tile edge, so the dash pattern runs on seamlessly across tiles.
 */
export const drawSiegeRangeTile2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "x" | "y"> | undefined,
  field: SiegeRangeField,
  px: number,
  py: number,
  size: number
): void => {
  if (!tile || field.size === 0) return;
  const edges = siegeRangeEdges(tile.x, tile.y, field);
  if (!edges.north && !edges.east && !edges.south && !edges.west) return;
  ctx.save();
  ctx.globalAlpha *= SIEGE_RANGE_ALPHA;
  ctx.strokeStyle = SIEGE_RANGE_COLOR;
  ctx.lineWidth = Math.max(1.5, size * 0.05);
  ctx.lineCap = "butt";
  const half = size / 2;
  const cx = px + half;
  const cy = py + half;
  for (const side of SIEGE_RANGE_SIDES) {
    if (!edges[side]) continue;
    const out = SIEGE_RANGE_OUTWARD[side];
    // Edge midpoint and the direction along the edge.
    const mx = cx + out.dx * half;
    const my = cy + out.dy * half;
    const ax = -out.dy;
    const ay = out.dx;
    ctx.setLineDash([size * 0.3, size * 0.2]);
    ctx.lineDashOffset = -size * 0.1;
    ctx.beginPath();
    ctx.moveTo(mx - ax * half, my - ay * half);
    ctx.lineTo(mx + ax * half, my + ay * half);
    ctx.stroke();
    if (!siegeRangeChevronAt(tile.x, tile.y, side)) continue;
    ctx.setLineDash([]);
    const wing = size * 0.13;
    const tipX = mx + out.dx * size * 0.22;
    const tipY = my + out.dy * size * 0.22;
    const baseX = mx + out.dx * size * 0.09;
    const baseY = my + out.dy * size * 0.09;
    ctx.beginPath();
    ctx.moveTo(baseX - ax * wing, baseY - ay * wing);
    ctx.lineTo(tipX, tipY);
    ctx.lineTo(baseX + ax * wing, baseY + ay * wing);
    ctx.stroke();
  }
  ctx.restore();
};
