// The only place that does hex-grid maths. Pointy-top hexes in "odd-r" offset coordinates (odd
// rows sit half a hex to the right), stored as one index. The map wraps east to west, never
// north to south: the first and last rows are polar ice.

export type Grid = { readonly width: number; readonly height: number };

export const indexOf = (grid: Grid, x: number, y: number): number => y * grid.width + (((x % grid.width) + grid.width) % grid.width);
export const xOf = (grid: Grid, index: number): number => index % grid.width;
export const yOf = (grid: Grid, index: number): number => Math.floor(index / grid.width);

// East, north-east, north-west, west, south-west, south-east.
const EVEN_ROW = [[1, 0], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1]] as const;
const ODD_ROW = [[1, 0], [1, -1], [0, -1], [-1, 0], [0, 1], [1, 1]] as const;

const computeSlots = (grid: Grid, index: number): number[] => {
  const x = xOf(grid, index);
  const y = yOf(grid, index);
  return (y % 2 === 0 ? EVEN_ROW : ODD_ROW).map(([dx, dy]) => (y + dy < 0 || y + dy >= grid.height ? -1 : indexOf(grid, x + dx, y + dy)));
};

type Table = { readonly slots: readonly (readonly number[])[]; readonly around: readonly (readonly number[])[] };
// One table per map size. Sizes are fixed by the rules, so this holds one entry in practice.
const tables = new Map<string, Table>();
const tableOf = (grid: Grid): Table => {
  const key = `${grid.width}x${grid.height}`;
  let table = tables.get(key);
  if (!table) {
    const slots = Array.from({ length: grid.width * grid.height }, (_, i) => computeSlots(grid, i));
    table = { slots, around: slots.map((list) => list.filter((n) => n >= 0)) };
    tables.set(key, table);
  }
  return table;
};

/** The neighbour in each of the six directions, or -1 past a pole. */
export const neighbourSlots = (grid: Grid, index: number): readonly number[] => tableOf(grid).slots[index] ?? [];
export const neighbours = (grid: Grid, index: number): readonly number[] => tableOf(grid).around[index] ?? [];

export const distance = (grid: Grid, a: number, b: number): number => {
  const rowA = yOf(grid, a);
  const rowB = yOf(grid, b);
  const qA = xOf(grid, a) - (rowA - (rowA & 1)) / 2;
  let best = Infinity;
  for (const shift of [-grid.width, 0, grid.width]) {
    const qB = xOf(grid, b) + shift - (rowB - (rowB & 1)) / 2;
    const dq = qA - qB;
    const dr = rowA - rowB;
    best = Math.min(best, (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2);
  }
  return best;
};

/** Every hex within `radius` of `index`, itself included. */
export const within = (grid: Grid, index: number, radius: number): number[] => {
  const seen = new Set([index]);
  let edge = [index];
  for (let step = 0; step < radius; step += 1) {
    const next: number[] = [];
    for (const at of edge) for (const n of neighbours(grid, at)) if (!seen.has(n)) { seen.add(n); next.push(n); }
    edge = next;
  }
  return [...seen];
};
