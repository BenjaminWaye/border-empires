import { isWonder, lengthOf, RULES, type Project } from "./content.js";
import { shiftIncome } from "./ground.js";
import type { Action, Cost, Game, GameEvent, House } from "./types.js";

const GROWTH = { forest: RULES.growForest, city: RULES.growCity, building: RULES.growBuilding } as const;
/** Growing something: dearer for each of its kind a House has grown already (or is about to), so no one kind is the answer to everything. */
export const growCoins = (game: Game, house: House, kind: keyof typeof GROWTH, more = 0): number =>
  GROWTH[kind].coins + GROWTH[kind].rise * (more + game.hexes.filter((at) => at.owner === house.id && at.piece?.kind === kind && at.piece.grown && !isWonder(at.piece.project ?? "")).length);

/** What an order does to a hex that is already in use: things grow, reefs are seeded, levees go up. */
export const workOn = (game: Game, house: House, action: Action, cost: Cost, events: GameEvent[]): void => {
  if (action.type !== "grow" && action.type !== "reef" && action.type !== "wall") return;
  const at = game.hexes[action.hex];
  if (!at) return;
  if (action.type === "grow") {
    if (at.piece) { shiftIncome(at.piece, house, 1); at.piece = { ...at.piece, grown: true }; }
    at.paid += cost.coins ?? 0;
    house.today.grown += 1;
    events.push({ type: "grown", house: house.id, hex: action.hex });
  } else if (action.type === "reef") {
    at.reef = house.id;
    house.today.reefs += 1;
    events.push({ type: "reefed", house: house.id, hex: action.hex });
  } else {
    at.walled = true;
    events.push({ type: "walled", house: house.id, hex: action.hex });
  }
};

/** A card that does nothing but pay coins isn't offered once it could no longer earn back its own price. */
export const tooLate = (game: Game, { kind, coins, points, perks, production = {}, warm, green }: Project): boolean =>
  (kind === "building" || kind === "module") && !points && !perks && !warm && !green && !production.plants && !production.heat && (production.coins ?? 0) * (RULES.earliestEnd[lengthOf(game)] + 1 - game.day) < coins;
