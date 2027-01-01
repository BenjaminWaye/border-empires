import { playDay } from "./ai.js";
import { check, endDay } from "./engine.js";
import { strongBid } from "./ground.js";
import { reachOf } from "./reach.js";
import { threatOf } from "./threat.js";
import type { Action, Game, GameEvent, House, Intent, SealedOrder } from "./types.js";

const WORTH = { city: 3, building: 2, forest: 1, claim: 0, buyout: 0 } as const;

const orderOf = ({ placement, project, hex }: SealedOrder): Action | undefined =>
  placement === "building" ? project === undefined ? undefined : { type: "play", project, hex } : placement === "forest" ? { type: "forest", hex, pay: "coins" } : placement === "buyout" ? undefined : { type: placement, hex };

/**
 * Each morning one rival is seen eyeing ground the player can reach too, so the player can get in the way. It is found by
 * letting each rival play its day on a copy of the planet, and the rival sticks to it when its real turn comes.
 */
export const announce = (game: Game): void => {
  game.intent = undefined;
  if (game.lastDay || game.phase !== "day") return;
  const mine = reachOf(game, 0);
  for (const { id } of [...game.houses].filter(({ id }) => id > 0).sort((a, b) => threatOf(game, b) - threatOf(game, a)).slice(0, 5)) {
    const twin = structuredClone(game);
    playDay(twin, id);
    const [best] = twin.pending.sealed.filter((order) => order.house === id && mine.has(order.hex) && WORTH[order.placement] > 0).sort((a, b) => WORTH[b.placement] - WORTH[a.placement]);
    const action = best && orderOf(best);
    if (best && action) { game.intent = { house: id, day: game.day, hex: best.hex, placement: best.placement, action, bid: best.bid }; return; }
  }
};

/** Ends the day, and has a rival show its hand for the next one. */
export const endDayInTheOpen = (game: Game): GameEvent[] => { const events = endDay(game); announce(game); return events; };

export const intentToday = (game: Game): Intent | undefined => (game.intent?.day === game.day ? game.intent : undefined);

/** What this House said it would do, if it still can. */
export const promised = (game: Game, house: House): Action | undefined => {
  const intent = intentToday(game);
  if (intent?.house !== house.id) return undefined;
  const verdict = check(game, house.id, intent.action);
  if (!verdict.ok) return undefined;
  const spare = house.resources.coins - (verdict.cost.coins ?? 0);
  return { ...intent.action, bid: Math.max(0, Math.min(spare, intent.bid)) } as Action;
};

/** A bid that should win this hex: enough for whoever has said they want it, or what usually wins. */
export const bidFor = (game: Game, hex: number): number => { const intent = intentToday(game); return Math.max(strongBid(game), intent?.hex === hex ? intent.bid + 1 : 0); };
