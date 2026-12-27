import { optionsFor } from "../rules/ai.js";
import { projectOf, RULES } from "../rules/content.js";
import { check, contenders, costIn } from "../rules/engine.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { poursUntilFlood, strongBid } from "../rules/ground.js";
import { forecast } from "../rules/threat.js";
import { gainIf, growthPoints, pointsNow } from "../rules/score.js";
import type { Action, Game } from "../rules/types.js";
import { costChips, count, h, sheet } from "./dom.js";

const SHOWN = 3;
type Idea = { readonly action: Action; readonly title: string; readonly why: string };

/** Building where tonight's or tomorrow's water falls is a trap unless somebody says so. */
const floodsSoon = (game: Game, action: Action): boolean => {
  if (action.type !== "forest" && action.type !== "city" && action.type !== "claim" && action.type !== "play") return false;
  const pours = action.hex === undefined ? 0 : poursUntilFlood(game, action.hex);
  return pours > 0 && pours <= RULES.poursPerNight * 2;
};
const pointsText = (game: Game, hex: number, kind: "forest" | "city" | "reef"): string => {
  const { total, awards } = gainIf(game, 0, hex, kind);
  return `${count(total - awards, "point")} now${awards > 0 ? `, and ${awards} for an award if you still hold it at the end` : ""}.`;
};
const ideaOf = (game: Game, action: Action): Idea | undefined => {
  switch (action.type) {
    case "forest": return { action, title: "Plant a forest", why: pointsText(game, action.hex, "forest") };
    case "city": return { action, title: "Found a city", why: `${pointsText(game, action.hex, "city")} Pays ${RULES.cityPays} coins every day and opens more land.` };
    case "reef": return { action, title: "Grow a reef", why: pointsText(game, action.hex, "reef") };
    case "buyout": { const at = game.hexes[action.hex]; const from = game.houses[at?.owner ?? -1]?.name ?? "a rival"; return at?.piece ? { action, title: `Take over a ${at.piece.kind} of ${from}`, why: at.piece.kind === "forest" ? pointsText(game, action.hex, "forest") : "It goes on paying, but you." } : { action, title: `Buy out a claim of ${from}`, why: "Good ground, and one less for them." }; }
    case "claim": return { action, title: "Claim a hex", why: game.hexes[action.hex]?.bonus ? "Its gift is yours at once." : "Holds good ground for later." };
    case "grow": return { action, title: game.hexes[action.hex]?.piece?.kind === "city" ? "Raise an arcology" : "Let a forest grow wild", why: "Good points for the price." };
    case "warm": return { action, title: `Raise warmth with ${action.pay}`, why: "1 point, and 1 more coin every day." };
    case "pour": return { action, title: `Pour water into ${game.basins[action.basin]?.name ?? "a basin"}`, why: "1 point, and 1 more coin every day." };
    case "play": return { action, title: projectOf(action.project).name, why: projectOf(action.project).text };
    case "guard": return { action, title: "Post a night watch", why: "You lead, so rivals will strike at you. The next one fails." };
    case "wall": return { action, title: "Build a levee", why: "The sea could take this hex soon." };
    default: return undefined;
  }
};

/** The best few orders open to the player, one of each sort, judged the way a rival House would. */
export const ideasFor = (game: Game): readonly Idea[] => {
  const me = game.houses[0];
  if (!me) return [];
  const seen = new Set<string>();
  const ideas: Idea[] = [];
  for (const { action, value } of optionsFor(game, me)) {
    if (value <= 0 || ideas.length >= SHOWN) break;
    const idea = floodsSoon(game, action) ? undefined : ideaOf(game, action);
    if (!idea || seen.has(action.type)) continue;
    seen.add(action.type);
    ideas.push(idea);
  }
  return ideas;
};

/** Forests ready to grow wild that today's coins can pay for. Late on there are many, and one tap each is a chore. */
export const readyToGrow = (game: Game): readonly number[] => {
  const ready = [...game.hexes.keys()].filter((hex) => game.hexes[hex]?.piece?.kind === "forest" && check(game, 0, { type: "grow", hex }).ok);
  return ready.slice(0, Math.floor((game.houses[0]?.resources.coins ?? 0) / RULES.growForest.coins));
};

/** What an order would add to the player's points if the contest ended tonight, and what it costs in coins. */
const lastDayValue = (game: Game, action: Action): { readonly points: number; readonly coins: number } | undefined => {
  const me = game.houses[0];
  if (!me) return undefined;
  const coins = costIn(game, me, action).coins ?? 0;
  switch (action.type) {
    case "forest": case "city": case "reef": return { points: gainIf(game, 0, action.hex, action.type).total, coins };
    case "grow": return { points: growthPoints(game, action.hex), coins };
    case "warm": return { points: 1, coins };
    case "play": { const project = projectOf(action.project); return { points: pointsNow(game, me, project) + (project.warm ?? 0) + (project.green ?? 0) + (action.hex === undefined ? 0 : breakthroughGain(game, me, action.hex, { owner: 0, piece: { kind: "building", project: action.project } })), coins }; }
    default: return undefined;
  }
};

/** On the last day only points count, so the ideas are simply what buys the most of them for the money. */
export const bestBuys = (game: Game): readonly Idea[] => {
  const me = game.houses[0];
  if (!me) return [];
  const seen = new Set<string>();
  return optionsFor(game, me).flatMap(({ action }) => {
    const value = lastDayValue(game, action);
    const idea = ideaOf(game, action);
    return value && idea && value.points > 0 && value.coins <= me.resources.coins ? [{ ...idea, ...value }] : [];
  }).sort((a, b) => b.points / (b.coins + 3) - a.points / (a.coins + 3)).filter(({ action }) => { const kind = action.type === "play" ? action.project : action.type; if (seen.has(kind)) return false; seen.add(kind); return true; }).slice(0, SHOWN).map(({ action, title, points, coins }) => ({ action, title, why: `${count(points, "point")} for ${count(coins, "coin")}.` }));
};

/** Three good moves for a player in a hurry. Each can be ordered from here, after a look at where it goes. */
export const advicePanel = (game: Game, order: (action: Action, hex?: number) => void, orderAll: (actions: readonly Action[]) => void, lookAt: (hex: number) => void, close: () => void): HTMLElement => {
  const me = game.houses[0];
  const ideas = game.lastDay ? bestBuys(game) : ideasFor(game);
  const heading = forecast(game, 0);
  const grove = readyToGrow(game);
  return sheet(game.lastDay ? "Best buys" : "Ideas for today", heading && ideas.length ? `The most points for your coins. You are heading for ${heading.mine}, ${heading.rival.name} for about ${heading.theirs}.` : ideas.length ? "Good moves, not always the best ones." : "Nothing more worth its price today. End the day.", close,
    h("div", { class: "list" }, grove.length > 1 && h("div", { class: "card" }, h("div", { class: "row" }, h("div", {}, h("h3", {}, `Let ${grove.length} forests grow wild`), h("small", {}, `${grove.reduce((sum, hex) => sum + growthPoints(game, hex), 0)} points, all at once.`)), costChips({ coins: grove.length * RULES.growForest.coins })), h("button", { class: "main", onclick: () => orderAll(grove.map((hex) => ({ type: "grow", hex }))) }, "Grow them all")), ...ideas.map(({ action, title, why }) => {
      const hex = "hex" in action ? action.hex : undefined;
      const spare = me ? me.resources.coins - (costIn(game, me, action).coins ?? 0) : 0;
      const bid = hex !== undefined && action.type !== "reef" && contenders(game, 0, hex).length > 0 ? Math.max(0, Math.min(spare, strongBid(game))) : 0;
      const final = bid > 0 ? { ...action, bid } as Action : action;
      return h("div", { class: "card" }, h("div", { class: "row" }, h("div", {}, h("h3", {}, title), h("small", {}, `${why}${bid > 0 ? ` A rival can reach it too, so this bids ${bid}${game.wonBids.length ? `. Recent winners bid ${game.wonBids.slice(0, 4).join(", ")}` : ""}.` : ""}`)), me && costChips(costIn(game, me, action), bid)),
        h("div", { class: "pair" }, h("button", { class: "main", disabled: !check(game, 0, final).ok, onclick: () => order(final, hex) }, "Do it"), hex !== undefined && h("button", { onclick: () => lookAt(hex) }, "Where?")));
    })));
};
