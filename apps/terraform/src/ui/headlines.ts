import { raidNews } from "./raids.js";
import { check, poursUntilFlood } from "../rules/engine.js";
import { nightsLeft } from "../rules/ground.js";
import { openPlots, plotCost } from "../rules/plots.js";
import { projectOf, RULES } from "../rules/content.js";
import type { Game, GameEvent } from "../rules/types.js";

export type Headline = { readonly text: string; readonly hex: number | undefined; readonly weight: number };
const SHOWN = 2;


const headlineOf = (game: Game, event: GameEvent, events: readonly GameEvent[]): Headline | undefined => {
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "A rival");
  const landerOf = (id: number): number | undefined => game.houses[id]?.afc;
  switch (event.type) {
    case "raided": {
      if (event.house === 0) return undefined;
      const what = `${raidNews(event)} of`;
      return { text: event.turned ? `${nameOf(event.target)} was on watch and stopped ${nameOf(event.house)}`.replace(/^you was/, "You were") : `${nameOf(event.house)} ${what} ${event.target === 0 ? "yours" : nameOf(event.target)}`, hex: event.hex, weight: event.target === 0 ? 10 : 6 };
    }
    case "struck": return event.house === 0 ? undefined : { text: event.turned ? `${nameOf(event.house)} strikes at ${nameOf(event.target)}, and the night watch turns it back` : `${nameOf(event.house)} strikes at ${nameOf(event.target)}: ${projectOf(event.project).name.toLowerCase()}`, hex: landerOf(event.target), weight: event.target === 0 ? 9 : 5 };
    case "flooded": return event.owner < 0 || !event.lost || (event.by !== 0 && event.owner !== 0) ? undefined : { text: event.owner === 0 ? `Water takes your ${event.lost.kind}` : `Your water takes a ${event.lost.kind} of ${nameOf(event.owner)}`, hex: event.hex, weight: event.owner === 0 ? 9 : 7 };
    case "bought": return event.house === 0 ? undefined : { text: `${nameOf(event.house)} ${event.piece ? `takes over a ${event.piece.kind}` : "buys out a claim"} of ${event.from === 0 ? "yours" : nameOf(event.from)}`, hex: event.hex, weight: event.from === 0 ? 8 : event.piece ? 6 : 2 };
    case "outbid": return event.house !== 0 || event.winner < 0 ? undefined : { text: `${nameOf(event.winner)} outbids you with ${event.bid} coins`, hex: event.hex, weight: 8 };
    case "played": {
      const points = [...(game.houses[event.house]?.played ?? [])].reverse().find((entry) => entry.id === event.project)?.points ?? 0;
      return event.house === 0 || points < 4 ? undefined : { text: `${nameOf(event.house)} plays ${projectOf(event.project).name.toLowerCase()} for ${points} points`, hex: landerOf(event.house), weight: 4 + points / 10 };
    }
    case "great": return { text: `${event.house === 0 ? "You win" : `${nameOf(event.house)} wins`} the ${projectOf(event.project).name} with ${event.bid} coins`, hex: landerOf(event.house), weight: 9 };
    case "milestone": return event.house === 0 || event.late ? undefined : { text: `${nameOf(event.house)} ${event.shared ? "shares" : "takes"} a milestone for ${event.shared ? RULES.milestoneTie : RULES.milestonePoints} points`, hex: landerOf(event.house), weight: 7 };
    case "grown": return event.house === 0 || game.hexes[event.hex]?.piece?.kind !== "city" ? undefined : { text: `${nameOf(event.house)} raises an arcology`, hex: event.hex, weight: 4 };
    case "placed": return event.house === 0 || event.placement !== "city" ? undefined : { text: `${nameOf(event.house)} founds a city`, hex: event.hex, weight: 3 };
    default: return undefined;
  }
};

/** The few things rivals did tonight that are most worth watching, the ones aimed at the player first. */
export const headlinesOf = (game: Game, events: readonly GameEvent[]): readonly Headline[] =>
  events.flatMap((event) => { const line = headlineOf(game, event, events); return line ? [line] : []; }).filter((line) => line.weight >= (game.day <= 4 ? 7 : 6)).sort((a, b) => b.weight - a.weight).slice(0, SHOWN).reverse();

/** What a strike did, said the moment it is ordered. */
export const strikeNews = (game: Game, done: readonly GameEvent[]): string | undefined => {
  const hit = done.find((event) => event.type === "struck" || event.type === "raided");
  if (hit?.type !== "struck" && hit?.type !== "raided") return undefined;
  const name = game.houses[hit.target]?.name ?? "They";
  const bounty = hit.bounty ? `. ${hit.bounty} points for you: they led` : "";
  if (hit.type === "raided") return hit.turned ? `${name} was on watch and lost nothing` : `${name} loses ${hit.points} ${hit.points === 1 ? "point" : "points"} and will not forget it${bounty}`;
  if (hit.turned) return `${name} was on watch. It lands on you ${hit.points ? "" : "tomorrow "}instead`;
  return hit.points ? `${name} loses ${hit.points} points${bounty}` : `${name} loses ${hit.coins ?? 0} coins tomorrow${bounty}`;
};

/** Why ending the day now may be a slip, if it looks like one. */
export const secondLook = (game: Game): string | undefined => {
  const me = game.houses[0];
  if (!me) return undefined;
  const [plot] = openPlots(game);
  if (game.lastDay && !plot && !game.fair.bids[0] && me.resources.coins >= 12) return `You still hold ${me.resources.coins} coins, and they are worth nothing after tonight. The World fair in Projects pays ${RULES.fairPoints} points for the biggest bid. Press Finish again to go on`;
  if (game.lastDay) return plot && plotCost(game, plot).points > 0 && check(game, 0, { type: "guard" }).ok ? `${game.houses[plot.house]?.name} will strike for ${plotCost(game, plot).points} points, and you have no watch. Press Finish again to go on` : undefined;
  const over = me.resources.coins - RULES.carry;
  if (over >= 10) return `You would lose ${over} coins tonight. Press End day again to go on`;
  const [wet] = game.kind.gentle ? [] : game.hexes.flatMap((hex, i) => (hex.owner === 0 && hex.piece && hex.piece.kind !== "afc" && !hex.walled && poursUntilFlood(game, i) > 0 && poursUntilFlood(game, i) <= RULES.poursPerNight ? [`${hex.piece.kind} in ${game.basins[hex.basin]?.name}`] : []));
  if (wet) return `The sea could take your ${wet} tonight. A levee keeps it dry: tap the hex. Press End day again to go on`;
  const ending = game.hexes.filter((hex, i) => hex.owner === 0 && !hex.piece && nightsLeft(game, i) === 1 && !game.pending.sealed.some((order) => order.house === 0 && order.hex === i)).length;
  if (ending && me.resources.coins >= 6) return `${ending === 1 ? "A claim of yours ends" : `${ending} of your claims end`} tonight. Tap ${ending === 1 ? "it" : "one"} to build or hold it longer. Press End day again to go on`;
  const idle = Object.values(me.today).every((done) => done === 0) && !game.pending.sealed.some(({ house }) => house === 0) && !game.fair.bids[0];
  return idle && me.resources.coins >= 20 ? "You have ordered nothing today. Press End day again to go on" : undefined;
};
