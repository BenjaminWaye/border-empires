import { projectOf, RULES } from "../rules/content.js";
import { AWARDS } from "../rules/score.js";
import type { Game, GameEvent } from "../rules/types.js";

export type Headline = { readonly text: string; readonly hex: number | undefined; readonly weight: number };
const SHOWN = 2;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const headlineOf = (game: Game, event: GameEvent, events: readonly GameEvent[]): Headline | undefined => {
  const nameOf = (id: number): string => (id === 0 ? "you" : game.houses[id]?.name ?? "A rival");
  const landerOf = (id: number): number | undefined => game.houses[id]?.afc;
  switch (event.type) {
    case "raided": {
      if (event.house === 0) return undefined;
      const what = event.kind === "city" ? "blacks out an arcology of" : "sets fire to a wild forest of";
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
    case "award": {
      const award = AWARDS.find(({ id }) => id === event.award);
      if (!award) return undefined;
      if (event.house === 0) return event.to > event.from ? { text: `You ${event.to === RULES.awardPoints[0] ? "take the lead" : event.to === RULES.awardTie ? "tie for the lead" : "come second"} for an award: ${lowerFirst(award.text)}`, hex: landerOf(0), weight: 6 } : undefined;
      const best = Math.max(...events.map((other) => (other.type === "award" && other.award === event.award && other.house > 0 && other.to > other.from ? other.to : 0)));
      const first = events.find((other) => other.type === "award" && other.award === event.award && other.house > 0 && other.to > other.from && other.to === best) === event;
      const mine = first && events.some((other) => other.type === "award" && other.award === event.award && other.house === 0 && other.to < other.from);
      return mine && event.to > event.from ? { text: `${nameOf(event.house)} is ahead of you for an award: ${lowerFirst(award.text)}`, hex: landerOf(event.house), weight: 9 } : undefined;
    }
    case "milestone": return event.house === 0 || event.late ? undefined : { text: `${nameOf(event.house)} ${event.shared ? "shares" : "takes"} a milestone for ${event.shared ? RULES.milestoneTie : RULES.milestonePoints} points`, hex: landerOf(event.house), weight: 7 };
    case "grown": return event.house === 0 || game.hexes[event.hex]?.piece?.kind !== "city" ? undefined : { text: `${nameOf(event.house)} raises an arcology`, hex: event.hex, weight: 4 };
    case "placed": return event.house === 0 || event.placement !== "city" ? undefined : { text: `${nameOf(event.house)} founds a city`, hex: event.hex, weight: 3 };
    default: return undefined;
  }
};

/** The few things rivals did tonight that are most worth watching, the ones aimed at the player first. */
export const headlinesOf = (game: Game, events: readonly GameEvent[]): readonly Headline[] =>
  events.flatMap((event) => { const line = headlineOf(game, event, events); return line ? [line] : []; }).filter((line) => line.weight >= (game.day <= 4 ? 7 : 6)).sort((a, b) => b.weight - a.weight).slice(0, SHOWN).reverse();
