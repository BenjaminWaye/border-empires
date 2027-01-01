import { distance } from "../rules/hex.js";
import { giftOf } from "./hexSheet.js";
import { windFrom } from "../view/layout.js";
import { sitesFor } from "./mapMarks.js";
import { greatIf, placesIf } from "../rules/places.js";
import { ownBeside } from "../rules/tally.js";
import { softSpots } from "../rules/raids.js";
import { legaciesOf, legacyFull } from "../rules/visions.js";
import { growCoins } from "../rules/works.js";
import { atLand, openPlots, plotCost } from "../rules/plots.js";
import { bidFor } from "../rules/intents.js";
import { optionsFor } from "../rules/ai.js";
import { projectOf, RULES } from "../rules/content.js";
import { act, check, contenders, costIn, reachOf } from "../rules/engine.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { nextFlood, poursUntilFlood } from "../rules/ground.js";
import { forecast, toBeat } from "../rules/threat.js";
import { gainIf, growthPoints, pointsNow, scoreOf } from "../rules/score.js";
import type { Action, Game } from "../rules/types.js";
import { costChips, count, h, lowerFirst, sheet, withArticle } from "./dom.js";

const SHOWN = 3;
type Idea = { readonly action: Action; readonly title: string; readonly why: string };

/** Building where tonight's or tomorrow's water falls is a trap unless somebody says so. */
const floodsSoon = (game: Game, action: Action): boolean => {
  if (action.type !== "forest" && action.type !== "city" && action.type !== "claim" && action.type !== "play") return false;
  const pours = action.hex === undefined ? 0 : poursUntilFlood(game, action.hex);
  return pours > 0 && pours <= RULES.poursPerNight * 2;
};
const pointsText = (game: Game, hex: number, kind: "forest" | "city" | "reef"): string => `${count(gainIf(game, 0, hex, kind).total, "point")} now.`;
/** Why here, in a few words: a move that is understood can be made again without asking. */
const because = (game: Game, hex: number, kind: "forest" | "city"): string => {
  const me = game.houses[0];
  if (!me) return "";
  const beside = ownBeside(game, me, hex, kind === "forest" ? "city" : "forest");
  const [place] = placesIf(game, me, hex, { owner: 0, piece: { kind } });
  const [great] = greatIf(game, me, hex, { owner: 0, piece: { kind } });
  if (great) return ` It closes the ring around your ${great.name.toLowerCase()} and makes it great.`;
  return `${beside > 0 ? ` It touches ${count(beside, kind === "forest" ? "city" : "forest", kind === "forest" ? "cities" : "forests")} of yours.` : ""}${place ? ` It makes ${withArticle(place.name.toLowerCase())}, worth ${RULES.placePoints} points: ${lowerFirst(place.text)}.` : ""}`;
};
/** What a building would score where it is meant to go. A wonder without a number looks like the least of the ideas, and is often the best. */
const buildingWorth = (game: Game, action: Action): string => {
  const me = game.houses[0];
  if (!me || action.type !== "play" || action.hex === undefined) return "";
  const [site] = sitesFor(game, me, action.project, new Set([action.hex]));
  return site && site.points > 0 ? `${count(site.points, "point")} now. ` : "";
};
/** What kind of help an idea is, so two of them are a choice and not a list to work through. */
const LATER: ReadonlySet<Action["type"]> = new Set(["city", "claim", "warm", "pour", "wall"]);
const helps = (game: Game, action: Action): string => (action.type === "claim" && game.hexes[action.hex]?.bonus ? "A gift today" : LATER.has(action.type) || (action.type === "play" && projectOf(action.project).kind === "module") ? "Pays off later" : "Points today");

const GROWTH = { forest: "Let a forest grow wild", city: "Raise an arcology", building: "Add a second storey", afc: "" } as const;
const ideaOf = (game: Game, action: Action): Idea | undefined => {
  switch (action.type) {
    case "forest": return { action, title: "Plant a forest", why: `${pointsText(game, action.hex, "forest")}${because(game, action.hex, "forest")}` };
    case "city": return { action, title: !reachOf(game, 0).has(action.hex) && game.hexes[action.hex]?.owner !== 0 ? "Send a colony" : "Found a city", why: `${pointsText(game, action.hex, "city")} Pays ${RULES.cityPays} coins every day and opens more land.${because(game, action.hex, "city")}` };
    case "reef": return { action, title: "Grow a reef", why: pointsText(game, action.hex, "reef") };
    case "buyout": { const at = game.hexes[action.hex]; const from = game.houses[at?.owner ?? -1]?.name ?? "a rival"; return at?.piece ? { action, title: `Take over a ${at.piece.kind} of ${from}`, why: at.piece.kind === "forest" ? pointsText(game, action.hex, "forest") : "It goes on paying, but you." } : { action, title: `Buy out a claim of ${from}`, why: "Good ground, and one less for them." }; }
    case "claim": { const ground = game.hexes[action.hex]; return { action, title: "Claim a hex", why: ground?.bonus ? `You get ${giftOf(ground)} at once, and keep the ground to build on.` : "Holds good ground for later." }; }
    case "grow": return { action, title: GROWTH[game.hexes[action.hex]?.piece?.kind ?? "forest"], why: `${count(growthPoints(game, action.hex), "point")} now, and it can no longer be taken over.` };
    case "warm": return { action, title: `Raise warmth with ${action.pay}`, why: "1 point, and 1 more coin every day." };
    case "pour": return { action, title: `Pour water into ${game.basins[action.basin]?.name ?? "a basin"}`, why: "1 point, and 1 more coin every day." };
    case "play": return { action, title: projectOf(action.project).name, why: `${buildingWorth(game, action)}${projectOf(action.project).text}` };
    case "wall": return { action, title: "Build a levee", why: "The sea could take this hex soon." };
    default: return undefined;
  }
};

/** Growing a forest and raising an arcology are the same order to the rules, but not to a player. */
const sortOf = ({ action, title }: Idea): string => (action.type === "grow" ? title : action.type);

/** The best few orders open to the player, one of each sort, judged the way a rival House would. */
export const ideasFor = (game: Game): readonly Idea[] => {
  const me = game.houses[0];
  if (!me) return [];
  const seen = new Set<string>();
  const ideas: Idea[] = [];
  for (const { action, value } of optionsFor(game, me)) {
    if (value <= 0 || ideas.length >= SHOWN) break;
    const idea = floodsSoon(game, action) ? undefined : ideaOf(game, action);
    if (!idea || seen.has(sortOf(idea))) continue;
    seen.add(sortOf(idea));
    ideas.push(idea);
  }
  // Heat only does one thing, so a House that has enough is always told of it.
  const warm: Action = { type: "warm", pay: "heat" };
  const heat = !seen.has("warm") && check(game, 0, warm).ok ? ideaOf(game, warm) : undefined;
  if (heat) ideas.push(heat);
  return ideas;
};

/** What letting this many more forests grow wild costs in all. */
export const groveCoins = (game: Game, many: number): number => { const me = game.houses[0]; return me ? Array.from({ length: many }, (_, i) => growCoins(game, me, "forest", i)).reduce((sum, coins) => sum + coins, 0) : 0; };

/** Forests ready to grow wild that today's coins can pay for. Late on there are many, and one tap each is a chore. */
export const readyToGrow = (game: Game): readonly number[] => {
  const ready = [...game.hexes.keys()].filter((hex) => game.hexes[hex]?.piece?.kind === "forest" && check(game, 0, { type: "grow", hex }).ok);
  const me = game.houses[0];
  return ready.filter((_, i) => me !== undefined && groveCoins(game, i + 1) <= me.resources.coins);
};

/** What the legacy already chosen would pay as things stand. It is only counted at the very end, but it grows with the map today. */
const legacyNow = (game: Game): number => { const me = game.houses[0]; const legacy = legaciesOf(game).find(({ id }) => id === me?.legacy); return me && legacy ? legacyFull(game, me, legacy) : 0; };
const legacyFrom = (game: Game, hex: number): number => {
  const at = game.hexes[hex];
  if (!at?.piece) return 0;
  const [piece, before] = [at.piece, legacyNow(game)];
  at.piece = { ...piece, grown: true };
  const gain = legacyNow(game) - before;
  at.piece = piece;
  return gain;
};

/** A strike at whoever is likeliest to win counts as much as points of one's own. */
const strikeBuy = (game: Game): Idea | undefined => {
  const [me, race] = [game.houses[0], forecast(game)];
  if (!me || !race || race.mine - race.theirs[0] > 12) return undefined;
  const spot = softSpots(game, race.rival.id)[0];
  const choices: readonly { action: Action; points: number }[] = [...(spot ? [{ action: { type: "raid", hex: spot.hex } as const, points: spot.points }] : []), { action: { type: "sabotage", target: race.rival.id }, points: RULES.sabotage.points }];
  const [best] = choices.filter(({ action }) => check(game, 0, action).ok).map((choice) => ({ ...choice, coins: costIn(game, me, choice.action).coins ?? 0 })).sort((a, b) => b.points / (b.coins + 3) - a.points / (a.coins + 3));
  return best && { action: best.action, title: `Strike at ${race.rival.name}`, why: `They lose ${count(best.points, "point")} for ${count(best.coins, "coin")}, unless they are on watch.` };
};

/** How much of that is the legacy already chosen, which pays only at the end. */
const legacyWorth = (game: Game, grove: readonly number[]): number => {
  const trial = structuredClone(game);
  for (const hex of grove) act(trial, 0, { type: "grow", hex });
  return legacyNow(trial) - legacyNow(game);
};

/** What growing all of these would really add. They can finish the same place together, so their own numbers don't simply add up. */
export const groveWorth = (game: Game, grove: readonly number[]): number => {
  const trial = structuredClone(game);
  const points = (): number => { const me = trial.houses[0]; return me ? scoreOf(trial, me).total + legacyNow(trial) : 0; };
  const before = points();
  for (const hex of grove) act(trial, 0, { type: "grow", hex });
  return points() - before;
};

/** What an order would add to the player's points if the contest ended tonight, and what it costs in coins. */
const lastDayValue = (game: Game, action: Action): { readonly points: number; readonly coins: number } | undefined => {
  const me = game.houses[0];
  if (!me) return undefined;
  const coins = costIn(game, me, action).coins ?? 0;
  switch (action.type) {
    case "forest": case "city": case "reef": return { points: gainIf(game, 0, action.hex, action.type).total, coins };
    case "grow": return { points: growthPoints(game, action.hex) + legacyFrom(game, action.hex), coins };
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
  }).sort((a, b) => b.points / (b.coins + 3) - a.points / (a.coins + 3)).filter((idea) => { const { action } = idea; const kind = action.type === "play" ? action.project : sortOf(idea); if (seen.has(kind)) return false; seen.add(kind); return true; }).slice(0, SHOWN).map(({ action, title, points, coins }): Idea => ({ action, title, why: `${count(points, "point")} for ${coins > 0 ? count(coins, "coin") : action.type === "warm" ? "your heat" : "your plants"}.` })).concat(strikeBuy(game) ?? []);
};

/** Today's ideas in the order they are listed. */
const listed = (game: Game): readonly Idea[] => {
  if (!game.lastDay) return ideasFor(game);
  const price = ({ action }: Idea): number => (game.houses[0] && costIn(game, game.houses[0], action).coins) ?? 0;
  return game.kind.ruthless ? [...bestBuys(game)].sort((a, b) => price(a) - price(b)) : bestBuys(game);
};
const hexOf = (game: Game, { action }: Idea): number | undefined => ("hex" in action ? action.hex : action.type === "pour" ? nextFlood(game, action.basin)[0] : undefined);
/** The hex each idea is about, under the number it has in the list. */
export const ideaHexes = (game: Game): readonly { readonly hex: number; readonly label: string }[] => listed(game).flatMap((idea, i) => { const hex = hexOf(game, idea); return hex === undefined ? [] : [{ hex, label: `${i + 1}` }]; });
/** "2 hexes north of your lander": an order that lands somewhere has to say where before it is given. */
export const whereIs = (game: Game, hex: number): string => {
  const home = game.houses[0]?.afc ?? -1;
  if (home < 0) return "";
  const far = distance(game.grid, home, hex);
  return far === 0 ? "At your lander" : `${far === 1 ? "Just" : `${far} hexes`} ${windFrom(game.grid, home, hex)} of your lander`;
};

/** Three good moves for a player in a hurry. Each can be ordered from here, after a look at where it goes. */
export const advicePanel = (game: Game, order: (action: Action, hex?: number) => void, orderAll: (actions: readonly Action[]) => void, lookAt: (hex: number) => void, close: () => void, endDay: () => void): HTMLElement => {
  const me = game.houses[0];
  // Against ruthless rivals the buys are listed but not ranked: weighing them is the last day's game.
  const ranked = !game.kind.ruthless;
  const ideas = listed(game);
  const heading = forecast(game);
  const grove = readyToGrow(game);
  const later = legacyWorth(game, grove);
  return sheet(game.lastDay ? ranked ? "Best buys" : "What still scores" : "Ideas for today", heading && ideas.length ? `${ranked ? "The most points for your coins." : "Cheapest first. Which are worth it is yours to judge."} You are at ${heading.now}. To be sure of winning, pass ${toBeat(game)?.points}.` : ideas.length ? `Good moves, not always the best ones.${me && ideas.reduce((sum, { action }) => sum + (costIn(game, me, action).coins ?? 0), 0) > me.resources.coins ? " Your coins won't cover them all: points today, or more later?" : ""}` : "Nothing more worth its price today. End the day.", close,
    ideas.length === 0 && grove.length < 2 && h("button", { class: "main", onclick: endDay }, game.lastDay ? "Finish" : "End day"),
    h("div", { class: "list" }, ...openPlots(game).slice(0, 1).map((plot) => {
      const action: Action = { type: "guard", what: atLand(game, plot) ? "land" : "lander" };
      const { points, coins } = plotCost(game, plot);
      return check(game, 0, action).ok && me ? h("div", { class: "card" }, h("div", { class: "row" }, h("div", {}, h("h3", {}, "Post a night watch"), h("small", {}, `Saves ${points ? count(points, "point") : count(coins, "coin")} from ${game.houses[plot.house]?.name}.`)), costChips(costIn(game, me, action))), h("button", { class: "main", onclick: () => order(action) }, "Do it")) : undefined;
    }), grove.length > 1 && h("div", { class: "card" }, h("div", { class: "row" }, h("div", {}, h("h3", {}, `Let ${grove.length} forests grow wild`), h("small", {}, `${groveWorth(game, grove) - later} points at once${later > 0 ? `, and ${later} more from your legacy at the end` : ""}.`)), costChips({ coins: groveCoins(game, grove.length) })), h("button", { class: "main", onclick: () => orderAll(grove.map((hex) => ({ type: "grow", hex }))) }, "Grow them all")), ...ideas.map(({ action, title, why }, i) => {
      const hex = "hex" in action ? action.hex : undefined;
      const at = hexOf(game, { action, title, why });
      const spare = me ? me.resources.coins - (costIn(game, me, action).coins ?? 0) : 0;
      const bid = hex !== undefined && action.type !== "reef" && contenders(game, 0, hex).length > 0 ? Math.max(0, Math.min(spare, bidFor(game, hex))) : 0;
      const final = bid > 0 ? { ...action, bid } as Action : action;
      return h("div", { class: "card" }, h("div", { class: "row" }, h("div", {}, h("h3", {}, at !== undefined && h("span", { class: "number" }, `${i + 1}`), title), at !== undefined && h("small", { class: "where" }, `${whereIs(game, at)}${game.lastDay ? "" : ". "}`, !game.lastDay && h("span", { class: "kind" }, helps(game, action))), at === undefined && !game.lastDay && h("small", { class: "kind" }, helps(game, action)), h("small", {}, `${why}${bid > 0 ? ` A rival can reach it too, so this bids ${bid}${game.wonBids.length ? `. Recent winners bid ${game.wonBids.slice(0, 4).join(", ")}` : ""}.` : ""}`)), me && costChips(costIn(game, me, action), bid)),
        h("div", { class: "pair" }, h("button", { class: "main", disabled: !check(game, 0, final).ok, onclick: () => order(final, hex) }, "Do it"), at !== undefined && h("button", { onclick: () => lookAt(at) }, "Where?")));
    })));
};
