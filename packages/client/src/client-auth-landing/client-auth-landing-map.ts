// Decorative backdrop for the title screen: a small square-tile world on which
// a handful of Houses grow their borders until the land is claimed, then the
// map is redrawn. Pure state + step functions so the growth is testable;
// client-auth-landing-map-canvas.ts paints it.

export type LandingMap = {
  cols: number;
  rows: number;
  /** true where the tile is water (never claimed). */
  water: boolean[];
  /** House index per tile, -1 when unclaimed. */
  owner: number[];
  houses: number;
  rand: () => number;
};

// Mulberry32: tiny deterministic PRNG so a seed always draws the same world.
export const seededRandom = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const neighbours = (map: Pick<LandingMap, "cols" | "rows">, index: number): number[] => {
  const x = index % map.cols;
  const y = Math.floor(index / map.cols);
  const out: number[] = [];
  if (x > 0) out.push(index - 1);
  if (x < map.cols - 1) out.push(index + 1);
  if (y > 0) out.push(index - map.cols);
  if (y < map.rows - 1) out.push(index + map.cols);
  return out;
};

const buildWater = (cols: number, rows: number, rand: () => number): boolean[] => {
  // A few round lakes; their total stays a minority of the map.
  const water = new Array<boolean>(cols * rows).fill(false);
  const lakes = 2 + Math.floor(rand() * 3);
  for (let l = 0; l < lakes; l += 1) {
    const cx = rand() * cols;
    const cy = rand() * rows;
    const r = 1.5 + rand() * Math.max(2, Math.min(cols, rows) / 7);
    for (let i = 0; i < water.length; i += 1) {
      const dx = (i % cols) - cx;
      const dy = Math.floor(i / cols) - cy;
      if (dx * dx + dy * dy <= r * r) water[i] = true;
    }
  }
  return water;
};

export const createLandingMap = (cols: number, rows: number, houses: number, seed: number): LandingMap => {
  const rand = seededRandom(seed);
  const water = buildWater(cols, rows, rand);
  const owner = new Array<number>(cols * rows).fill(-1);
  const map: LandingMap = { cols, rows, water, owner, houses: 0, rand };
  const land = water.flatMap((w, i) => (w ? [] : [i]));
  for (let h = 0; h < houses && land.length > 0; h += 1) {
    const pick = land.splice(Math.floor(rand() * land.length), 1)[0];
    if (pick === undefined) break;
    owner[pick] = h;
    map.houses = h + 1;
  }
  return map;
};

/** Each House claims up to `claimsPerHouse` free land tiles next to its border. Returns tiles claimed. */
export const stepLandingMap = (map: LandingMap, claimsPerHouse = 1): number => {
  let claimed = 0;
  for (let h = 0; h < map.houses; h += 1) {
    for (let c = 0; c < claimsPerHouse; c += 1) {
      const frontier: number[] = [];
      for (let i = 0; i < map.owner.length; i += 1) {
        if (map.owner[i] !== h) continue;
        for (const n of neighbours(map, i)) {
          if (map.owner[n] === -1 && !map.water[n]) frontier.push(n);
        }
      }
      const pick = frontier[Math.floor(map.rand() * frontier.length)];
      if (pick === undefined) break;
      map.owner[pick] = h;
      claimed += 1;
    }
  }
  return claimed;
};

/** True when a tile's edge toward `neighbour` is a border between two different owners (or owned vs. unowned). */
export const isBorderEdge = (map: LandingMap, index: number, neighbour: number): boolean =>
  map.owner[index] !== -1 && map.owner[neighbour] !== map.owner[index];
