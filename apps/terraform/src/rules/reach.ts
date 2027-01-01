import { projectOf, RULES, traitOf, lengthOf } from "./content.js";
import { distance, neighbours, within } from "./hex.js";
import { placesOf } from "./places.js";
import type { Game, House, Meter, Perks } from "./types.js";

export const houseAt = (game: Game, id: number): House => {
  const house = game.houses[id];
  if (!house) throw new Error(`No House ${id}`);
  return house;
};

export const perk = (house: House, key: keyof Perks): number =>
  (traitOf(house.traitId).perks[key] ?? 0) + house.modules.reduce((sum, id) => sum + (projectOf(id).perks?.[key] ?? 0), 0);

/** The rival whose lander stands closest to the player's. */
export const neighbourOf = (game: Game): House | undefined => {
  const mine = game.houses[0]?.afc ?? -1;
  return mine < 0 ? undefined : [...game.houses].filter((house) => house.id > 0 && house.afc >= 0).sort((a, b) => distance(game.grid, mine, a.afc) - distance(game.grid, mine, b.afc))[0];
};

export const share = (game: Game, meter: Meter): number => Math.min(1, game.meters[meter] / game.goals[meter]);

// Reach per House, dropped whenever a city, a module or the AFC changes it.
const reachCache = new WeakMap<Game, Map<number, ReadonlySet<number>>>();
export const reachChanged = (game: Game): void => { reachCache.delete(game); };

/** The last stretch, when everyone reaches further and spare plants can be sent on. */
export const isLate = (game: Game): boolean => game.day >= RULES.breakthroughDays[lengthOf(game)][1];

/** The hexes touching a House's lander or one of its cities are its home ground. */
const homeOf = (game: Game, id: number): ReadonlySet<number> => {
  const home = new Set<number>();
  game.hexes.forEach((hex, i) => { if (hex.owner === id && (hex.piece?.kind === "city" || hex.piece?.kind === "afc")) for (const h of neighbours(game.grid, i)) home.add(h); });
  return home;
};

/** Whether a hex would be in reach, were it not beside a rival's lander or city. */
export const onRivalHome = (game: Game, id: number, hex: number): boolean => rawReach(game, houseAt(game, id)).has(hex) && !reachOf(game, id).has(hex);

const rawReach = (game: Game, house: House): Set<number> => {
  const reach = new Set<number>();
  if (house.afc < 0) return reach;
  const far = RULES.reach + (isLate(game) ? RULES.lateReach : 0);
  for (const h of within(game.grid, house.afc, far + perk(house, "reach"))) reach.add(h);
  game.hexes.forEach((hex, i) => { if (hex.owner === house.id && hex.piece?.kind === "city") for (const h of within(game.grid, i, far)) reach.add(h); });
  for (const { hex } of placesOf(game, house)) for (const h of within(game.grid, hex, far + RULES.placeReach)) reach.add(h);
  return reach;
};

const computeReach = (game: Game, id: number): ReadonlySet<number> => {
  const reach = rawReach(game, houseAt(game, id));
  // No rival can build on home ground, unless it is their home ground too.
  const own = homeOf(game, id);
  for (const other of game.houses) if (other.id !== id) for (const hex of homeOf(game, other.id)) if (!own.has(hex)) reach.delete(hex);
  return reach;
};

/** Every hex a House's AFC and cities let it claim and build on. */
export const reachOf = (game: Game, id: number): ReadonlySet<number> => {
  let cached = reachCache.get(game);
  if (!cached) reachCache.set(game, (cached = new Map()));
  let reach = cached.get(id);
  if (!reach) cached.set(id, (reach = computeReach(game, id)));
  return reach;
};

/** Rivals to outbid for this hex, once auctions have begun. Among gentle rivals there are none. */
export const contenders = (game: Game, id: number, hex: number): number[] => (game.day < RULES.auctionsFrom || game.kind.gentle ? [] : rivalsReaching(game, id, hex));

/** The House whose own building has all but closed around an open hex. Nobody else can build there: a gap in a garden belongs to the garden. */
export const encloserOf = (game: Game, hex: number): number | undefined => {
  if (game.hexes[hex]?.owner !== -1) return undefined;
  const around = neighbours(game.grid, hex).flatMap((n) => { const at = game.hexes[n]; return at?.piece && at.owner >= 0 ? [at.owner] : []; });
  return around.find((id) => around.filter((other) => other === id).length >= RULES.enclosedBy);
};

/** The other Houses that could also build on this unowned hex today. */
export const rivalsReaching = (game: Game, id: number, hex: number): number[] =>
  game.hexes[hex]?.owner === -1 ? game.houses.filter((other) => other.id !== id && (encloserOf(game, hex) ?? other.id) === other.id && reachOf(game, other.id).has(hex)).map((other) => other.id) : [];
