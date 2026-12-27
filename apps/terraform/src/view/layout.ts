import { xOf, yOf, type Grid } from "../rules/hex.js";

// Scene units match Border Empires tiles, so its AFC and drones fit at their own scale: one hex is
// about the size of the 3x3 ground an AFC stands on there.
export const HEX = 1.7;
export const COLUMN = Math.sqrt(3) * HEX;
export const ROW = 1.5 * HEX;
export const SEA_LEVEL = -0.12;

export const mapWidth = (grid: Grid): number => grid.width * COLUMN;
export const mapDepth = (grid: Grid): number => (grid.height - 1) * ROW;
export const centreOf = (grid: Grid, hex: number): { x: number; z: number } => {
  const row = yOf(grid, hex);
  return { x: (xOf(grid, hex) + (row % 2) * 0.5) * COLUMN, z: row * ROW };
};
/** Corner `i` of a pointy-top hex; edge `i` runs from corner `i` to `i + 1`. */
export const corner = (i: number, size = HEX): { x: number; z: number } => {
  const angle = (Math.PI / 180) * (60 * i - 30);
  return { x: Math.cos(angle) * size, z: Math.sin(angle) * size };
};
/** Neighbour slot (east, NE, NW, W, SW, SE) to the edge it lies across. North is -z. */
export const EDGE_OF_SLOT = [0, 5, 4, 3, 2, 1] as const;

/** Shortest x offset between two points on a map that wraps. */
export const wrapDelta = (dx: number, width: number): number => dx - Math.round(dx / width) * width;

export const hash = (n: number, salt = 0): number => {
  const s = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));
export const ease = (t: number): number => { const u = clamp01(t); return u * u * (3 - 2 * u); };

/** Whether a spot is near enough to the middle of the view that the map needn't move to show it. */
export const inView = (view: { readonly x: number; readonly z: number; readonly zoom: number }, at: { readonly x: number; readonly z: number }): boolean => Math.hypot(at.x - view.x, at.z - view.z) < view.zoom * 0.3;

const WINDS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"] as const;
/** Where one hex lies from another, the short way round the planet, in words a player can follow on the map. */
export const windFrom = (grid: Grid, from: number, to: number): string => {
  const [a, b] = [centreOf(grid, from), centreOf(grid, to)];
  const turn = Math.atan2(b.z - a.z, wrapDelta(b.x - a.x, mapWidth(grid))) / (Math.PI / 4);
  return WINDS[(Math.round(turn) + 8) % 8] ?? "east";
};
/** The view that holds all of these hexes at once. */
export const framing = (grid: Grid, hexes: readonly number[]): { readonly x: number; readonly z: number; readonly zoom: number } | undefined => {
  const [first] = hexes;
  if (first === undefined) return undefined;
  const from = centreOf(grid, first);
  const steps = hexes.map((hex) => { const at = centreOf(grid, hex); return { x: wrapDelta(at.x - from.x, mapWidth(grid)), z: at.z - from.z }; });
  const mid = (values: readonly number[]): number => (Math.min(...values) + Math.max(...values)) / 2;
  const wide = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
  const [xs, zs] = [steps.map(({ x }) => x), steps.map(({ z }) => z)];
  return { x: from.x + mid(xs), z: from.z + mid(zs), zoom: Math.min(40, 20 + Math.max(wide(xs), wide(zs)) * 1.8) };
};
