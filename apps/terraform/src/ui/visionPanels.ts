import { RULES } from "../rules/content.js";
import { breakthroughGain } from "../rules/aiVisions.js";
import { reachOf, roomAt } from "../rules/engine.js";
import { awardsOf, milestonesOf } from "../rules/score.js";
import type { Action, Game } from "../rules/types.js";
import { breakthroughDays, breakthroughOf, breakthroughPoints, breakthroughsFor, legaciesOf, legacyFull } from "../rules/visions.js";
import { count, h, icon, sheet, type IconName } from "./dom.js";

const LOOKS: Readonly<Record<string, IconName>> = { "living-shores": "plants", "coral-gardens": "star", "company-towns": "works", "harbour-cities": "home", "old-growth": "plants", "deep-woods": "plants" };
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const BUILDS: Readonly<Record<string, { readonly kind: "forest" | "city" | "building" | "reef"; readonly one: string; readonly many: string }>> = {
  "living-shores": { kind: "forest", one: "place in reach for one", many: "places in reach for one" }, "deep-woods": { kind: "forest", one: "place in reach for one", many: "places in reach for one" },
  "coral-gardens": { kind: "reef", one: "sea hex in reach", many: "sea hexes in reach" }, "harbour-cities": { kind: "city", one: "place in reach for one", many: "places in reach for one" }, "company-towns": { kind: "building", one: "place in reach for one", many: "places in reach for one" }
};
/** How much room the player has for this today: the seas still rise, so none yet is not never. */
const spotsText = (game: Game, id: string): string => {
  const me = game.houses[0];
  const build = BUILDS[id];
  if (!me) return "";
  if (!build) { const young = game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "forest" && !hex.piece.grown).length; return young ? `${count(young, "forest")} of yours can still grow wild.` : "None yet: plant forests first."; }
  const trial = { ...me, breakthroughs: [id] };
  const fits = [...new Set([...reachOf(game, 0), ...game.hexes.keys()])].filter((hex) => roomAt(game, 0, hex, build.kind) && breakthroughGain(game, trial, hex, build.kind === "reef" ? { reef: 0 } : { owner: 0, piece: { kind: build.kind } }) > 0).length;
  return fits ? `${count(fits, build.one, build.many)} today.` : id === "deep-woods" ? "None yet: it needs a thick wood." : id === "company-towns" ? "None yet: it needs free ground beside your city." : "None yet: the seas have to rise first.";
};

/** One free choice out of three that changes how the player's map scores for the rest of the contest. */
export const breakthroughPanel = (game: Game, order: (action: Action) => void, close: () => void): HTMLElement => {
  const me = game.houses[0];
  const open = me ? breakthroughsFor(game, me) : [];
  const names = me?.breakthroughs.map((id) => breakthroughOf(id)?.name) ?? [];
  return sheet("Choose a breakthrough", "Free, and yours for the rest of the contest. It changes where building pays.", close,
    h("div", { class: "list" }, ...open.map((id) => {
      const entry = breakthroughOf(id);
      if (!me || !entry) return "";
      const now = breakthroughPoints(game, me, [id]);
      const takers = game.houses.filter((house) => house.id > 0 && house.breakthroughs.includes(id)).length;
      return h("button", { class: "act vision", onclick: () => order({ type: "adopt", breakthrough: id }) }, h("span", { class: "art life" }, icon(LOOKS[id] ?? "star")), h("span", {}, h("h3", {}, entry.name), h("small", {}, entry.text), h("strong", {}, `${now ? `${count(now, "point")} at once. ` : ""}${spotsText(game, id)}`), takers > 0 && h("small", {}, `${count(takers, "rival")} chose it.`)));
    })),
    names.length > 0 && h("small", {}, `You already have ${names.join(" and ")}.`),
    h("small", {}, "Not sure? Close this and look at your map first. You can choose any day before the last."));
};

/** The last day's gamble: the best-looking legacy is the one a stronger rival may want too. */
export const legacyPanel = (game: Game, order: (action: Action) => void, close: () => void): HTMLElement => {
  const me = game.houses[0];
  return sheet("What will you be remembered for?", "Choose one. Rivals choose in secret tonight.", close,
    h("p", {}, "Full points, unless a rival with more of it leaves the same legacy. Then you get half."),
    h("div", { class: "list" }, ...legaciesOf(game).map((legacy) => {
      const mine = me ? legacyFull(game, me, legacy) : 0;
      const stronger = game.houses.filter((house) => house.id > 0 && legacyFull(game, house, legacy) > mine).sort((a, b) => legacyFull(game, b, legacy) - legacyFull(game, a, legacy)).map((house) => `${house.name.replace("House ", "")} ${legacyFull(game, house, legacy)}`);
      const chosen = me?.legacy === legacy.id;
      return h("button", { class: "act legacy", pressed: chosen, onclick: () => order({ type: "legacy", legacy: legacy.id }) }, h("h3", {}, `${legacy.name}: ${count(mine, "point")}`), h("small", {}, `${legacy.text}.`), mine > 0 && h("strong", { class: stronger.length ? "risk" : "sure" }, stronger.length ? `${Math.floor(mine / 2)} if picked by a rival with more: ${stronger.slice(0, 3).join(", ")}${stronger.length > 3 ? ` and ${stronger.length - 3} more` : ""}.` : "Nobody has more, so this is certain unless one catches up tonight."), chosen && h("small", {}, "Your choice"));
    })));
};

/** Where the player stands for each legacy, so building towards one can start on day 1. */
export const legacyRows = (game: Game): readonly HTMLElement[] => legaciesOf(game).map((legacy) => {
  const me = game.houses[0];
  const best = [...game.houses].filter((house) => house.id > 0).sort((a, b) => legacyFull(game, b, legacy) - legacyFull(game, a, legacy))[0];
  return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, `${legacy.name}. ${legacy.text}`), h("small", {}, `You ${me ? legacyFull(game, me, legacy) : 0}. ${best ? `${best.name.replace("House ", "")} ${legacyFull(game, best, legacy)}` : ""}.`)));
});

/** Everything this planet pays for, on one card, before the first order. */
export const planetCard = (game: Game, begin: () => void): HTMLElement => {
  const part = (points: string, title: string, items: readonly string[]): HTMLElement => h("div", { class: "goalset" }, h("span", { class: "medal", style: "--medal:#ffd65c" }, points), h("div", {}, h("h3", {}, title), h("p", {}, `${items.map((item, i) => (i ? lowerFirst(item) : item)).join("; ")}.`)));
  return h("section", { class: "sheet tall", label: "This planet" },
    h("div", {}, h("h2", {}, "What this planet rewards"), h("small", {}, "It is different every time. You can find it again in Standings.")),
    part(`${RULES.milestonePoints}`, "Milestones, for the first to get there", milestonesOf(game).map(({ text }) => text)),
    part(`${RULES.awardPoints[0]}`, "Awards, handed out at the very end", awardsOf(game).map(({ text }) => text)),
    part("?", "Your legacy: on the last day, choose one", legaciesOf(game).map(({ text }) => text)),
    h("p", { class: "tip" }, `On day ${breakthroughDays(game)[0]} you choose a breakthrough that changes how your map scores. Until then: found a city, then plant forests around it.`),
    h("button", { class: "main", onclick: begin }, "Begin"));
};
