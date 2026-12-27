// Places: what a House's map turns into when the right things stand together. Each kind scores once, and gets a name on the map.
import { RULES } from "./content.js";
import { neighbours } from "./hex.js";
import { byTheSea, ownBeside } from "./tally.js";
import type { Game, Hex, House } from "./types.js";

export type PlaceId = "harbour" | "garden" | "heartwood" | "lagoon" | "yard" | "belt" | "terraces" | "elders" | "mangrove" | "quarter";
export type PlaceKind = { readonly id: PlaceId; readonly name: string; readonly text: string; readonly called: (house: string) => string; /** Whether this hex is one. */ readonly is: (game: Game, house: House, hex: number) => boolean };

const has = (game: Game, house: House, hex: number, kind: string): boolean => game.hexes[hex]?.owner === house.id && game.hexes[hex]?.piece?.kind === kind;

const reefsBeside = (game: Game, house: House, hex: number): number => neighbours(game.grid, hex).filter((n) => game.hexes[n]?.reef === house.id).length;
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
  { id: "quarter", name: "Old quarter", text: "A building with a second storey, beside your city", called: (house) => `${house} Quarter`, is: (game, house, hex) => has(game, house, hex, "building") && game.hexes[hex]?.piece?.grown === true && ownBeside(game, house, hex, "city") >= 1 }
];

export type Place = { readonly kind: PlaceKind; readonly hex: number; readonly name: string };
/** The places a House has made, one of each kind at most. */
export const placesOf = (game: Game, house: House): readonly Place[] => PLACES.flatMap((kind) => {
  const hex = game.hexes.findIndex((_, i) => kind.is(game, house, i));
  return hex < 0 ? [] : [{ kind, hex, name: kind.called(house.name.replace("House ", "")) }];
});
export const placePoints = (game: Game, house: House): number => placesOf(game, house).length * RULES.placePoints;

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
