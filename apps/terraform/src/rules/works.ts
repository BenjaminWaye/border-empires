import { shiftIncome } from "./ground.js";
import type { Action, Cost, Game, GameEvent, House } from "./types.js";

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
