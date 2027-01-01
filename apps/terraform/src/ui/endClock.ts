import { likelyEnd } from "../rules/ai.js";
import { RULES, lengthOf } from "../rules/content.js";
import { earliestEnd, stepsPerNight } from "../rules/engine.js";
import type { Game, Meter } from "../rules/types.js";

const NAMES: Readonly<Record<Meter, string>> = { temperature: "warmth", oxygen: "oxygen", oceans: "water" };
/** The soonest the last day can come: the planet must be finished, it takes only so many steps a night, and no contest ends before its set day. */
export const soonestEnd = (game: Game): number => {
  if (game.lastDay) return game.day;
  const nights = Math.max(1, ...(Object.keys(NAMES) as Meter[]).map((meter) => Math.ceil((game.goals[meter] - game.meters[meter]) / stepsPerNight(game)[meter])));
  return Math.min(RULES.lastDay[lengthOf(game)], Math.max(earliestEnd(game), game.day + nights));
};
/** When the contest ends and what is still missing, so nobody loses a turn to a surprise. */
export const endText = (game: Game): string => {
  if (game.lastDay) return "The planet is finished. Only points count today.";
  const [soonest, likely] = [soonestEnd(game), Math.max(soonestEnd(game), likelyEnd(game))];
  if (game.kind.quick) return `Day ${soonest}${soonest < RULES.lastDay.quick ? ` or ${RULES.lastDay.quick}` : ""} is the last, finished or not.`;
  const missing = (Object.keys(NAMES) as Meter[]).filter((meter) => game.meters[meter] < game.goals[meter]).map((meter) => `${game.goals[meter] - game.meters[meter]} ${NAMES[meter]}`);
  if (missing.length === 0) return `The planet is ready. The last day is day ${soonest}: no ${lengthOf(game)} contest ends sooner.`;
  return `Last day: day ${soonest} at the earliest${likely > soonest ? `, day ${likely} at this pace` : ""}. The planet still needs ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.`;
};
