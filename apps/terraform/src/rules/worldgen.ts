import { BASIN_NAMES, GREATS, PROJECTS, RULES, TRAITS, traitOf } from "./content.js";
import { distance, neighbours, within, yOf, type Grid } from "./hex.js";
import { random, shuffle } from "./rng.js";
import type { Basin, Bonus, Game, Hex, House } from "./types.js";
import { BREAKTHROUGHS, LEGACIES } from "./visions.js";

const BASIN_COUNT = 5;
const BASIN_SPACING = 5;

const smoothHeights = (grid: Grid, holder: { rng: number }): number[] => {
  let heights = Array.from({ length: grid.width * grid.height }, () => random(holder));
  for (let pass = 0; pass < 2; pass += 1) {
    heights = heights.map((h, i) => {
      const around = neighbours(grid, i);
      return (h * 2 + around.reduce((sum, n) => sum + (heights[n] ?? 0), 0)) / (2 + around.length);
    });
  }
  const low = Math.min(...heights);
  const high = Math.max(...heights);
  return heights.map((h) => (h - low) / (high - low));
};

/** Grows each basin from its lowest point outward; the order is the order in which it floods. */
const carveBasins = (grid: Grid, heights: readonly number[], holder: { rng: number }): number[][] => {
  const inner = heights.map((_, i) => i).filter((i) => yOf(grid, i) >= 2 && yOf(grid, i) <= grid.height - 3);
  const centres: number[] = [];
  for (let spacing = BASIN_SPACING; centres.length < BASIN_COUNT && spacing > 2; spacing -= 1) {
    for (const i of [...inner].sort((a, b) => (heights[a] ?? 0) - (heights[b] ?? 0))) {
      if (centres.length < BASIN_COUNT && centres.every((c) => distance(grid, c, i) >= spacing)) centres.push(i);
    }
  }
  const taken = new Set(centres);
  return centres.map((centre) => {
    const hexes = [centre];
    const size = 6 + 2 * Math.floor(random(holder) * 2);
    while (hexes.length < size) {
      const rim = hexes.flatMap((h) => neighbours(grid, h)).filter((n) => !taken.has(n) && yOf(grid, n) >= 1 && yOf(grid, n) <= grid.height - 2);
      const next = rim.sort((a, b) => distance(grid, centre, a) + (heights[a] ?? 0) - distance(grid, centre, b) - (heights[b] ?? 0))[0];
      if (next === undefined) break;
      taken.add(next);
      hexes.push(next);
    }
    if (hexes.length % RULES.hexesPerPour === 1) taken.delete(hexes.pop() ?? -1);
    return hexes;
  });
};

const rollBonus = (holder: { rng: number }): Bonus | undefined => {
  const roll = random(holder);
  if (roll < 0.14) return { kind: "plants", amount: 2 };
  if (roll < 0.24) return { kind: "heat", amount: 3 };
  if (roll < 0.36) return { kind: "coins", amount: 4 };
  if (roll < 0.4) return { kind: "project", amount: 1 };
  return undefined;
};

/** Ground an AFC may land on: dry land outside every basin. */
export const canLand = (game: Game, hex: number): boolean => {
  const at = game.hexes[hex];
  return at !== undefined && at.terrain === "land" && at.basin < 0 && at.owner < 0 && game.houses.every((house) => house.afc < 0 || distance(game.grid, house.afc, hex) >= RULES.afcSpacing);
};

/** How good a landing site is: open dry ground and bonuses close by, with a coast to come. */
export const siteScore = (game: Game, hex: number): number =>
  within(game.grid, hex, RULES.reach).reduce((score, i) => {
    const at = game.hexes[i];
    if (!at || i === hex) return score;
    const near = distance(game.grid, hex, i) === 1 ? 1 : 0.6;
    if (at.terrain === "ice") return score - 0.2;
    return score + near * (at.basin >= 0 ? 0.45 : 1) + (at.bonus ? 0.8 : 0);
  }, 0);

/** The best site of each neighbourhood, shown to the player as good places to start all over the map. Any other dry hex works too. */
export const goodSites = (game: Game): ReadonlySet<number> => {
  const scores = new Map(game.hexes.flatMap((_, hex) => (canLand(game, hex) ? [[hex, siteScore(game, hex)] as const] : [])));
  const middle = [...scores.values()].sort((a, b) => a - b)[Math.floor(scores.size / 2)] ?? 0;
  return new Set([...scores].filter(([hex, score]) => score > middle && within(game.grid, hex, 2).every((near) => near === hex || (scores.get(near) ?? -1) < score || ((scores.get(near) ?? -1) === score && near > hex))).map(([hex]) => hex));
};

/** The best of the good sites, away from the edges of the map where half the view would be empty, and near a sea to come. */
export const bestSite = (game: Game): number | undefined => {
  const inside = (hex: number): number => { const row = Math.floor(hex / game.grid.width); return Math.min(row, game.grid.height - 1 - row) >= 3 ? 1 : 0; };
  // Low ground two or three hexes off becomes a shore to build around, without drowning what stands at home.
  const shore = (hex: number): number => (within(game.grid, hex, 3).some((near) => (game.hexes[near]?.basin ?? -1) >= 0) ? 1 : 0);
  return [...goodSites(game)].sort((a, b) => inside(b) - inside(a) || shore(b) - shore(a) || siteScore(game, b) - siteScore(game, a))[0];
};

export type Setup = { readonly gentle?: boolean; readonly daily?: boolean; readonly short?: boolean; /** Shorter still. It counts as short everywhere else. */ readonly quick?: boolean; readonly ruthless?: boolean; /** The player has never finished a contest. */ readonly first?: boolean };

/** One race of each kind, so no planet is all forests: what grows, where people settle, and what gets built. */
const MILESTONE_POOLS = [["forester", "warden", "reefkeeper"], ["founder", "harbourmaster", "pathfinder"], ["machinist", "patron", "works"]];
/** Every planet offers World shaper and one milestone from each pool. */
const drawPrizes = (seed: number): string[] => {
  const holder = { rng: (seed ^ 0x5bd1e995) | 0 };
  return ["shaper", ...MILESTONE_POOLS.flatMap((pool) => shuffle(holder, pool).slice(0, 1))];
};

/** The legacy each House is made for. The player's own is always on offer, so no planet turns its strengths into a mistake. Among ruthless rivals it never is, so the way to win is not plain on day 1. */
const SUITS: Readonly<Record<string, string>> = { verdant: "reserve", rangers: "reserve", tidal: "blue-world", coastal: "blue-world", forge: "guild", drovers: "guild", engineers: "archive", builders: "metropolis" };
const SHORE = ["coral-gardens", "living-shores", "harbour-cities"];
const WOODS = ["old-growth", "deep-woods"];
const drawVisions = (seed: number, trait: string | undefined, ruthless: boolean): { breakthroughs: string[]; legacies: string[] } => {
  const holder = { rng: (seed ^ 0x2f6e2b1) | 0 };
  // One of each three needs a shore, one pays for woods and one for neither, so every House finds one that fits its map.
  const kinds = [SHORE, WOODS, BREAKTHROUGHS.map(({ id }) => id).filter((id) => !SHORE.includes(id) && !WOODS.includes(id))].map((kind) => shuffle(holder, kind));
  const breakthroughs = [0, 1].flatMap((turn) => kinds.flatMap((kind) => kind.slice(turn, turn + 1)));
  const own = SUITS[trait ?? ""];
  const drawn = shuffle(holder, LEGACIES.map(({ id }) => id));
  return { breakthroughs, legacies: own === undefined ? drawn.slice(0, 3) : ruthless ? drawn.filter((id) => id !== own).slice(0, 3) : [own, ...drawn.filter((id) => id !== own).slice(0, 2)] };
};

export const newGame = (seed: number, humanTrait: string | undefined, setup: Setup = {}): Game => {
  const holder = { rng: seed | 0 };
  const grid: Grid = { width: RULES.width, height: RULES.height };
  const heights = smoothHeights(grid, holder);
  const carved = carveBasins(grid, heights, holder);
  const basinOf = new Map(carved.flatMap((hexes, basin) => hexes.map((hex) => [hex, basin] as const)));
  const hexes: Hex[] = heights.map((height, i) => {
    const row = yOf(grid, i);
    // A quick contest starts warm enough for half the polar ice to be gone already.
    const ice = (row === 0 || row === grid.height - 1) && !(setup.quick && (i + row) % 2 === 0 && RULES.quick.thawed >= RULES.meltAt[0]);
    return { terrain: ice ? "ice" : "land", basin: basinOf.get(i) ?? -1, height, owner: -1, piece: undefined, bonus: rollBonus(holder), paid: 0 };
  });
  const names = shuffle(holder, BASIN_NAMES);
  const basins: Basin[] = carved.map((list, i) => ({ name: names[i] ?? `Basin ${i + 1}`, hexes: list, filled: 0 }));

  const rivals = shuffle(holder, TRAITS.filter((trait) => trait.id !== humanTrait));
  const seats = humanTrait === undefined ? rivals : [traitOf(humanTrait), ...rivals];
  const houses: House[] = seats.slice(0, RULES.houses).map((trait, id) => ({
    id,
    name: trait.house,
    traitId: trait.id,
    ai: humanTrait === undefined || id > 0,
    resources: { coins: RULES.startCoins + (setup.quick ? RULES.quick.coins : 0) + (trait.start.coins ?? 0), plants: trait.start.plants ?? 0, heat: trait.start.heat ?? 0 },
    production: { coins: (trait.production.coins ?? 0) + (id === 0 ? 0 : setup.ruthless ? RULES.ruthless.daily : setup.gentle ? RULES.gentle.daily : setup.short ? RULES.fair.daily : RULES.fair.long), plants: trait.production.plants ?? 0, heat: trait.production.heat ?? 0 },
    rating: RULES.startRating,
    projectPoints: 0,
    afc: -1,
    offer: [],
    hand: [],
    modules: [],
    breakthroughs: [],
    played: [],
    charge: "",
    today: { forests: 0, claims: 0, cities: 0, steps: 0, projects: 0, grown: 0, redraws: 0, reefs: 0 },
    alertUntil: 0,
    sabotages: 0, watches: 0,
    relief: 0,
    guarded: false,
    caughtOn: 0,
    struck: { coins: 0 }
  }));
  return {
    grid,
    rng: holder.rng,
    day: 0,
    phase: "landing",
    hexes,
    basins,
    houses,
    meters: setup.quick ? { temperature: Math.round(RULES.shortGoals.temperature * RULES.quick.thawed), oxygen: Math.round(RULES.shortGoals.oxygen * RULES.quick.thawed), oceans: 0 } : { temperature: 0, oxygen: 0, oceans: 0 },
    goals: setup.short ? { ...RULES.shortGoals } : { temperature: RULES.temperatureGoal, oxygen: RULES.oxygenGoal, oceans: carved.reduce((sum, list) => sum + list.length / RULES.hexesPerPour, 0) - RULES.sparePours },
    pending: { warm: [], green: [], pours: [], sealed: [] },
    milestones: {},
    followers: {},
    deck: shuffle(holder, [...PROJECTS, ...PROJECTS].map((project) => project.id)),
    lastDay: false,
    dawn: [],
    yesterday: [],
    wonBids: [],
    kind: { daily: setup.daily === true, gentle: setup.gentle === true, ruthless: setup.ruthless === true, short: setup.short === true, ...(setup.quick ? { quick: true } : {}), ...(setup.first && !setup.ruthless ? { first: true } : {}) },
    seed,
    prizes: drawPrizes(seed),
    ...drawVisions(seed, humanTrait, setup.ruthless === true),
    greats: shuffle({ rng: (seed ^ 0x3c6ef372) | 0 }, GREATS.map(({ id }) => id)),
    fair: { bids: {} },
    metersBefore: { temperature: 0, oxygen: 0, oceans: 0 }
  };
};
