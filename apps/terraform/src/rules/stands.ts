import { RULES } from "./content.js";
import { houseAt } from "./reach.js";
import { onWatch } from "./rivalry.js";
import type { Game, GameEvent, House } from "./types.js";

/** Who a last stand is made against: this morning's leader, for a House far enough behind to have nothing to lose. */
export const standTarget = (game: Game, id: number): House | undefined => {
  if (!game.lastDay || game.kind.gentle) return undefined;
  const best = Math.max(...game.dawn.map(({ total }) => total));
  const leader = game.dawn.findIndex(({ total }) => total === best);
  return best - (game.dawn[id]?.total ?? 0) >= RULES.stand.behind ? game.houses[leader] : undefined;
};

export const standProblem = (game: Game, house: House): string | undefined =>
  game.stand !== undefined ? "Somebody already makes a last stand tonight" : standTarget(game, house.id) ? undefined : `Only on the last day, from ${RULES.stand.behind} points behind`;

/**
 * Settled once everyone has given their orders, so the challenger can't know whether the leader will be on watch.
 * It takes points straight from the leader, or costs the challenger some if it is stopped.
 */
export const settleStand = (game: Game, events: GameEvent[]): void => {
  if (game.stand === undefined) return;
  const house = houseAt(game, game.stand);
  const target = standTarget(game, house.id);
  if (!target) return;
  const won = !onWatch(game, target);
  house.projectPoints += won ? RULES.stand.points : -RULES.stand.risk;
  if (won) target.projectPoints -= RULES.stand.points;
  events.push({ type: "stand", house: house.id, target: target.id, won });
};
