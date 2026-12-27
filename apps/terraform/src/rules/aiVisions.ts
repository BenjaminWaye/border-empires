// How the AI weighs breakthroughs and legacies. It sees only what a player can see.
import { RULES } from "./content.js";
import { act } from "./engine.js";
import { random } from "./rng.js";
import type { Game, GameEvent, Hex, House } from "./types.js";
import { isLate } from "./reach.js";
import { wonderPoints } from "./wonders.js";
import { breakthroughOf, breakthroughPoints, breakthroughsFor, legaciesOf, legacyFull, pledgeDay, type Legacy } from "./visions.js";

/** What Houses lean towards when two choices look alike. */
const LEANS: Readonly<Record<string, readonly string[]>> = {
  verdant: ["old-growth", "deep-woods"], tidal: ["coral-gardens", "living-shores"], forge: ["company-towns"], builders: ["harbour-cities"],
  engineers: ["company-towns"], drovers: ["company-towns"], coastal: ["harbour-cities", "living-shores"], rangers: ["deep-woods", "living-shores"]
};

export const chooseBreakthrough = (game: Game, house: House): void => {
  const best = breakthroughsFor(game, house).map((id) => ({ id, worth: breakthroughPoints(game, house, [id]) * 0.6 + (LEANS[house.traitId]?.includes(id) ? 2 : 0) + (breakthroughOf(id)?.each ?? 0) + random(game) * 2 })).sort((a, b) => b.worth - a.worth)[0];
  if (best) act(game, house.id, { type: "adopt", breakthrough: best.id });
};

/** The points a House's breakthroughs would add if this hex changed. */
export const breakthroughGain = (game: Game, house: House, hex: number, change: Partial<Hex>): number => {
  const at = game.hexes[hex];
  if (!at || (house.breakthroughs.length === 0 && !isLate(game))) return 0;
  const was = { owner: at.owner, piece: at.piece, reef: at.reef };
  const before = breakthroughPoints(game, house) + wonderPoints(game, house);
  Object.assign(at, change);
  const gain = breakthroughPoints(game, house) + wonderPoints(game, house) - before;
  Object.assign(at, was);
  return gain;
};

/** The legacy a House would take if it looked only at its own. */
const obviousLegacy = (game: Game, house: House): string | undefined => [...legaciesOf(game)].sort((a, b) => legacyFull(game, house, b) - legacyFull(game, house, a))[0]?.id;

/** What a legacy is likely to bring: a rival with more of it cuts it, and is far likelier to pick it when it is that rival's best. */
export const legacyHope = (game: Game, house: House, legacy: Legacy): number => {
  const mine = legacyFull(game, house, legacy);
  if (game.kind.gentle && house.id === 0) return mine;
  const alone = game.houses.filter((other) => other !== house && legacyFull(game, other, legacy) > mine).reduce((chance, other) => chance * (other.pledged ? (other.legacy === legacy.id ? 0 : 1) : obviousLegacy(game, other) === legacy.id ? 0.35 : 0.8), 1);
  return mine * (RULES.sharedLegacy + (1 - RULES.sharedLegacy) * alone);
};

/** A House well ahead for a legacy may pledge itself to it for the bonus. Later on, one that would be beaten pledges to keep its points whole. */
const pledges = (game: Game, house: House): Legacy | undefined => {
  if (house.pledged || game.day < pledgeDay(game) || random(game) > 0.4) return undefined;
  const beaten = (legacy: Legacy, by: number): boolean => game.houses.some((other) => other !== house && legacyFull(game, other, legacy) + by > legacyFull(game, house, legacy));
  const late = game.day >= pledgeDay(game) + 2;
  return [...legaciesOf(game)].sort((a, b) => legacyFull(game, house, b) - legacyFull(game, house, a)).find((legacy) => legacyFull(game, house, legacy) >= 5 && (late || !beaten(legacy, 2)));
};
export const chooseLegacy = (game: Game, house: House): GameEvent[] => {
  if (house.pledged) return [];
  if (!game.lastDay) { const pledge = pledges(game, house); return pledge ? act(game, house.id, { type: "legacy", legacy: pledge.id }) : []; }
  const best = legaciesOf(game).map((legacy) => ({ legacy, hope: legacyHope(game, house, legacy) * (0.9 + random(game) * 0.2) })).sort((a, b) => b.hope - a.hope)[0];
  return best ? act(game, house.id, { type: "legacy", legacy: best.legacy.id }) : [];
};

type Deed = "wild" | "city" | "play" | "building" | "reef" | "claim";
const FEEDS: Readonly<Record<string, Partial<Record<Deed, number>>>> = { reserve: { wild: 2 }, metropolis: { city: 2 }, archive: { play: 1, building: 1 }, "blue-world": { reef: 1 }, homeland: { claim: 0.5 }, guild: { building: 2 } };
/** Near the end every House builds towards the legacy that suits it best. */
export const legacyPull = (game: Game, house: House, deed: Deed): number => {
  if (house.pledged) return FEEDS[house.legacy ?? ""]?.[deed] ?? 0;
  // Ruthless rivals close behind on the legacy the player pledged race for it: whoever passes them takes the pledge's bonus away.
  const [me] = game.houses;
  const prize = game.kind.ruthless && me?.pledged && house !== me ? legaciesOf(game).find(({ id }) => id === me.legacy) : undefined;
  if (me && prize && legacyFull(game, me, prize) - legacyFull(game, house, prize) <= RULES.contestWithin) return 1.5 * (FEEDS[prize.id]?.[deed] ?? 0);
  const [best] = legaciesOf(game).map((legacy) => ({ id: legacy.id, hope: legacyHope(game, house, legacy) })).sort((a, b) => b.hope - a.hope);
  return best ? FEEDS[best.id]?.[deed] ?? 0 : 0;
};
