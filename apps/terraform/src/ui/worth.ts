import { likelyEnd } from "../rules/ai.js";
import { RULES, type Project } from "../rules/content.js";
import { costOf, share } from "../rules/engine.js";
import { reachChanged, reachOf } from "../rules/reach.js";
import { pointsNow } from "../rules/score.js";
import type { Game, House } from "../rules/types.js";
import { count } from "./dom.js";

export type Worth = { readonly text: string; readonly tone: "good" | "plain" | "poor" };

/** Upgrades that save or pay a few coins each time something is done, and what that something is called. */
const EACH_TIME = [
  ["forestCoins", "forest", "forests"], ["forestPays", "forest", "forests"], ["pourCoins", "pour of water", "pours of water"], ["warmCoins", "step of warmth", "steps of warmth"],
  ["cityCoins", "city", "cities"], ["projectCoins", "more project", "more projects"], ["buildCoins", "building or upgrade", "buildings or upgrades"], ["lifePays", "Life project", "Life projects"],
  ["pourPlants", "pour of water", "pours of water"], ["cityPlants", "city", "cities"]
] as const;
/** What a plant saves in coins when a forest is paid for with it. */
const PLANT = RULES.forestCoins / RULES.forestPlants;

/** How many more hexes the lander would reach with this fitted. */
const opened = (game: Game, id: string): number => {
  const trial = structuredClone(game);
  const before = reachOf(trial, 0).size;
  trial.houses[0]?.modules.push(id);
  reachChanged(trial);
  return reachOf(trial, 0).size - before;
};

/**
 * What a project comes to by the last day, set against its price. A daily rate or a discount says nothing by itself:
 * it is a bargain on day 2 and money thrown away on the last.
 */
export const worthOf = (game: Game, house: House, project: Project): Worth | undefined => {
  if (project.strike || project.guard) return undefined;
  const cost = costOf(house, { type: "play", project: project.id });
  const price = cost.coins ?? 0;
  const days = Math.max(0, likelyEnd(game) - game.day);
  const steps = (share(game, "temperature") < 1 ? project.warm ?? 0 : 0) + (share(game, "oxygen") < 1 ? project.green ?? 0 : 0) + (project.pours ?? 0);
  const points = pointsNow(game, house, project) + steps;
  const paid = (resource: "coins" | "plants" | "heat"): number => (project.gain?.[resource] ?? 0) + (project.production?.[resource] ?? 0) * days;
  const coins = paid("coins") + steps * days;

  const daily = Object.values(project.production ?? {}).some((amount) => amount > 0);
  if (daily && days === 0 && points === 0) return { text: "Pays nothing now: this is the last day.", tone: "poor" };

  if (project.perks?.reach) { const more = opened(game, project.id); return { text: more > 0 ? `Opens ${count(more, "more hex", "more hexes")} to build on.` : "Opens nothing new today.", tone: more > 3 ? "good" : more > 0 ? "plain" : "poor" }; }
  const [saves] = EACH_TIME.flatMap(([key, one, many]) => { const each = Math.abs(project.perks?.[key] ?? 0) * (key === "pourPlants" || key === "cityPlants" ? PLANT : 1); return each > 0 ? [count(Math.ceil(price / each), one, many)] : []; });
  if (saves) return { text: days === 0 ? `Pays for itself after ${saves}, and this is the last day.` : `Pays for itself after ${saves}.`, tone: days === 0 ? "poor" : "plain" };

  if (project.perks?.coastCoins) return { text: `Brings ${count(coins, "coin")} by the last day, and more each time you build beside the sea.`, tone: days === 0 ? "poor" : "plain" };
  // Plants and heat are told as the coins they save, so every card can be weighed in the same coin.
  const [plants, heat] = [paid("plants"), paid("heat")];
  const warming = Math.floor(heat / (costOf(house, { type: "warm", pay: "heat" }).heat ?? RULES.warmHeat));
  const saved = Math.round(plants * PLANT) + warming * RULES.warmCoins;
  const spares = [plants > 0 && `${plants} plants`, warming > 0 && `heat for ${count(warming, "step")} of warmth`].filter((part): part is string => typeof part === "string").join(" and ");
  const by = days > 0 && (daily || steps > 0) ? " by the last day" : "";
  const left = price - coins - saved;

  if (points > 0) {
    if (left <= 0) return { text: `Pays back its ${price} coins${by}, and scores ${count(points, "point")}.`, tone: "good" };
    const each = Math.round(left / points);
    return { text: `${count(points, "point")} for ${count(left, "coin")}${coins + saved > 0 ? ", after what it pays back" : ""}${points > 1 ? `: about ${each} each` : ""}.`, tone: each <= RULES.worth.good ? "good" : each > RULES.worth.poor ? "poor" : "plain" };
  }
  const brings = [coins > 0 && `${coins} coins`, spares].filter(Boolean).join(" and ");
  if (coins + saved > 0) return { text: `Brings ${brings}${by}. ${saved > 0 ? `Worth about ${count(coins + saved, "coin")}` : left < 0 ? `${count(-left, "more coin")} than it costs` : left === 0 ? "Just what it costs" : "Less than it costs"}.`, tone: left < 0 ? "good" : left === 0 ? "plain" : "poor" };
  if (project.per) return { text: "Scores nothing yet. It counts what you own when you play it.", tone: "poor" };
  return daily || project.gain ? { text: "Too little time left to buy anything with it.", tone: "poor" } : undefined;
};
