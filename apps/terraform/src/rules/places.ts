// Places: what a House's map turns into when the right things stand together. Each kind scores once, and gets a name on the map.
import { isWonder, RULES } from "./content.js";
import { neighbours } from "./hex.js";
import { byTheSea, ownBeside } from "./tally.js";
import type { Game, Hex, House } from "./types.js";

export type PlaceId = "harbour" | "garden" | "heartwood" | "lagoon" | "yard" | "belt" | "terraces" | "elders" | "mangrove" | "quarter" | "port" | "works" | "crossing" | "plaza" | "island" | "polder" | "court" | "commons";
export type PlaceKind = { readonly id: PlaceId; readonly name: string; readonly text: string; /** A secret: until it is made, the book shows only this. */ readonly hint?: string; readonly called: (house: string) => string; /** Whether this hex is one. */ readonly is: (game: Game, house: House, hex: number) => boolean };

const has = (game: Game, house: House, hex: number, kind: string): boolean => game.hexes[hex]?.owner === house.id && game.hexes[hex]?.piece?.kind === kind;

const reefsBeside = (game: Game, house: House, hex: number): number => neighbours(game.grid, hex).filter((n) => game.hexes[n]?.reef === house.id).length;
/** How many different rivals hold a hex like this beside here. */
const rivalsBeside = (game: Game, house: House, hex: number, like: (at: Hex) => boolean): number => new Set(neighbours(game.grid, hex).flatMap((n) => { const at = game.hexes[n]; return at && at.owner >= 0 && at.owner !== house.id && like(at) ? [at.owner] : []; })).size;
const seaBeside = (game: Game, hex: number): number => neighbours(game.grid, hex).filter((n) => game.hexes[n]?.terrain === "ocean").length;
const built = (game: Game, house: House, hex: number): boolean => { const at = game.hexes[hex]; return at?.owner === house.id && at.piece !== undefined && at.piece.kind !== "afc"; };

export const PLACES: readonly PlaceKind[] = [
  { id: "harbour", name: "Harbour town", text: "A city beside the ocean, touching one of your buildings", called: (house) => `Port ${house}`, is: (game, house, hex) => has(game, house, hex, "city") && byTheSea(game, hex) && ownBeside(game, house, hex, "building") > 0 },
  { id: "garden", name: "Garden city", text: "A city touching 4 of your forests", called: (house) => `${house} Gardens`, is: (game, house, hex) => has(game, house, hex, "city") && ownBeside(game, house, hex, "forest") >= 4 },
  { id: "heartwood", name: "Heartwood", text: "A forest touching 5 of your forests", called: (house) => `${house} Heartwood`, is: (game, house, hex) => has(game, house, hex, "forest") && ownBeside(game, house, hex, "forest") >= 5 },
  { id: "lagoon", name: "Coral lagoon", text: "A reef touching 2 of your reefs", called: (house) => `${house} Lagoon`, is: (game, house, hex) => game.hexes[hex]?.reef === house.id && reefsBeside(game, house, hex) >= 2 },
  { id: "yard", name: "Builders' yard", text: "A building touching 2 of your buildings", called: (house) => `${house} Yard`, is: (game, house, hex) => has(game, house, hex, "building") && ownBeside(game, house, hex, "building") >= 2 },
  { id: "belt", name: "Green belt", text: "A forest touching 2 of your cities", called: (house) => `${house} Green`, is: (game, house, hex) => has(game, house, hex, "forest") && ownBeside(game, house, hex, "city") >= 2 },
  { id: "mangrove", name: "Mangrove", text: "A forest touching 2 ocean hexes", called: (house) => `${house} Mangrove`, is: (game, house, hex) => has(game, house, hex, "forest") && neighbours(game.grid, hex).filter((n) => game.hexes[n]?.terrain === "ocean").length >= 2 },
  { id: "elders", name: "Elder grove", text: "A wild forest touching 2 of your wild forests", called: (house) => `${house} Elders`, is: (game, house, hex) => has(game, house, hex, "forest") && game.hexes[hex]?.piece?.grown === true && neighbours(game.grid, hex).filter((n) => has(game, house, n, "forest") && game.hexes[n]?.piece?.grown).length >= 2 },
  { id: "terraces", name: "Hanging terraces", text: "An arcology touching 3 of your forests", called: (house) => `${house} Terraces`, is: (game, house, hex) => has(game, house, hex, "city") && game.hexes[hex]?.piece?.grown === true && ownBeside(game, house, hex, "forest") >= 3 },
  { id: "quarter", name: "Old quarter", text: "A building with a second storey, beside your city", called: (house) => `${house} Quarter`, is: (game, house, hex) => has(game, house, hex, "building") && game.hexes[hex]?.piece?.grown === true && ownBeside(game, house, hex, "city") >= 1 },
  { id: "port", name: "Coral port", text: "A city touching 2 of your reefs", called: (house) => `${house} Coral Port`, is: (game, house, hex) => has(game, house, hex, "city") && reefsBeside(game, house, hex) >= 2 },
  { id: "works", name: "Woodland works", text: "A building touching 3 of your forests", called: (house) => `${house} Woodworks`, is: (game, house, hex) => has(game, house, hex, "building") && ownBeside(game, house, hex, "forest") >= 3 },
  { id: "crossing", name: "Market crossing", text: "A city touching land of 2 rivals", called: (house) => `${house} Crossing`, is: (game, house, hex) => has(game, house, hex, "city") && rivalsBeside(game, house, hex, () => true) >= 2 },
  { id: "plaza", name: "Grand plaza", text: "An arcology touching 2 of your buildings", called: (house) => `${house} Plaza`, is: (game, house, hex) => has(game, house, hex, "city") && game.hexes[hex]?.piece?.grown === true && ownBeside(game, house, hex, "building") >= 2 },
  { id: "island", name: "Island retreat", text: "Anything you built with ocean on 5 sides", hint: "Sea to the left, sea to the right", called: (house) => `${house} Retreat`, is: (game, house, hex) => built(game, house, hex) && seaBeside(game, hex) >= 5 },
  { id: "polder", name: "Polder", text: "Something you built behind a levee, touching 2 ocean hexes", hint: "Dry feet where everyone else would swim", called: (house) => `${house} Polder`, is: (game, house, hex) => built(game, house, hex) && game.hexes[hex]?.walled === true && seaBeside(game, hex) >= 2 },
  { id: "court", name: "Wonder court", text: "A wonder touching 4 things you built", hint: "A wonder likes company", called: (house) => `${house} Court`, is: (game, house, hex) => built(game, house, hex) && isWonder(game.hexes[hex]?.piece?.project ?? "") && neighbours(game.grid, hex).filter((n) => built(game, house, n)).length >= 4 },
  { id: "commons", name: "Shared forest", text: "A forest touching forests of 2 rivals", hint: "Trees don't care about borders", called: (house) => `${house} Commons`, is: (game, house, hex) => has(game, house, hex, "forest") && rivalsBeside(game, house, hex, (at) => at.piece?.kind === "forest") >= 2 }
];

/** Whether nothing around this hex is left open: each of six neighbours is sea, or something its House built. */
const ringed = (game: Game, house: House, hex: number): boolean => {
  const around = neighbours(game.grid, hex);
  return around.length === 6 && around.every((n) => { const at = game.hexes[n]; return at?.terrain === "ocean" || (at?.owner === house.id && at.piece !== undefined); });
};

/** A great place has its ring closed, and scores more for it. */
export type Place = { readonly kind: PlaceKind; readonly hex: number; readonly name: string; readonly great: boolean };
/** The places a House has made, one of each kind at most, and a great one if it has any. */
export const placesOf = (game: Game, house: House): readonly Place[] => {
  const whole = game.hexes.flatMap((at, i) => ((at.owner === house.id || at.reef === house.id) && ringed(game, house, i) ? [i] : []));
  // One ring makes one place great, whatever else stands on the same hex, and rings that lean on each other count once.
  const used = new Set<number>();
  return PLACES.flatMap((kind) => {
    const first = game.hexes.findIndex((_, i) => kind.is(game, house, i));
    if (first < 0) return [];
    const best = whole.find((i) => !used.has(i) && kind.is(game, house, i));
    if (best !== undefined) for (const n of [best, ...neighbours(game.grid, best)]) used.add(n);
    return [{ kind, hex: best ?? first, great: best !== undefined, name: `${best === undefined ? "" : "Great "}${kind.called(house.name.replace("House ", ""))}` }];
  });
};
/** A House's great places and the rings around them. They can't be taken over or raided: what is finished stays finished. */
export const greatGround = (game: Game, house: House): ReadonlySet<number> => new Set(placesOf(game, house).filter(({ great }) => great).flatMap(({ hex }) => [hex, ...neighbours(game.grid, hex)]));
export const inGreatPlace = (game: Game, hex: number): boolean => {
  const owner = game.houses[game.hexes[hex]?.owner ?? -1];
  return owner !== undefined && greatGround(game, owner).has(hex);
};
export const placePoints = (game: Game, house: House): number => placesOf(game, house).reduce((sum, { great }) => sum + RULES.placePoints + (great ? RULES.greatPlace : 0), 0);

/** The kinds of place that would become great if this hex changed. */
export const greatIf = (game: Game, house: House, hex: number, change: Partial<Hex>): readonly PlaceKind[] => {
  const at = game.hexes[hex];
  if (!at) return [];
  const was = { owner: at.owner, piece: at.piece, reef: at.reef };
  Object.assign(at, change);
  const whole = [hex, ...neighbours(game.grid, hex)].filter((n) => (game.hexes[n]?.owner === house.id || game.hexes[n]?.reef === house.id) && ringed(game, house, n));
  const made = whole.length === 0 ? [] : PLACES.filter((kind) => whole.some((n) => kind.is(game, house, n)));
  const after = made.length === 0 ? [] : placesOf(game, house).filter(({ great }) => great);
  Object.assign(at, was);
  if (after.length === 0) return [];
  const before = placesOf(game, house).filter(({ great }) => great);
  const had = new Set(before.map(({ kind }) => kind.id));
  return after.map(({ kind }) => kind).filter(({ id }) => !had.has(id)).slice(0, Math.max(0, after.length - before.length));
};
/** The points from new places and great ones if this hex changed. */
export const placeGain = (game: Game, house: House, hex: number, change: Partial<Hex>): number => placesIf(game, house, hex, change).length * RULES.placePoints + greatIf(game, house, hex, change).length * RULES.greatPlace;

/** The kinds of place a House would gain if this hex changed. */
export const placesIf = (game: Game, house: House, hex: number, change: Partial<Hex>): readonly PlaceKind[] => {
  const at = game.hexes[hex];
  if (!at) return [];
  const was = { owner: at.owner, piece: at.piece, reef: at.reef };
  // Only this hex and those beside it can turn into something, which keeps this quick enough to ask for every hex.
  const near = [hex, ...neighbours(game.grid, hex)];
  Object.assign(at, change);
  const made = PLACES.filter((kind) => near.some((n) => kind.is(game, house, n)));
  Object.assign(at, was);
  return made.filter((kind) => !game.hexes.some((_, i) => kind.is(game, house, i)));
};
