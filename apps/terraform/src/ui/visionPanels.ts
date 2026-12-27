import { RULES, lengthOf } from "../rules/content.js";
import { breakthroughGain, legacyHope } from "../rules/aiVisions.js";
import { reachOf, roomAt } from "../rules/engine.js";
import { milestonesOf } from "../rules/score.js";
import type { Action, Game } from "../rules/types.js";
import { pledgeDay, breakthroughDays, breakthroughOf, breakthroughPoints, breakthroughsFor, legaciesOf, legacyFull, sharedLegacy, type Legacy } from "../rules/visions.js";
import { leaderOf, neighbourSays, portrait } from "./faces.js";
import { neighbours } from "../rules/hex.js";
import { neighbourOf } from "../rules/reach.js";
import { byTheSea } from "../rules/tally.js";
import { count, h, lowerFirst, icon, sheet, twice, type IconName, picture } from "./dom.js";

const LOOKS: Readonly<Record<string, IconName>> = { "living-shores": "plants", "coral-gardens": "star", "company-towns": "works", "harbour-cities": "home", "old-growth": "plants", "deep-woods": "plants", "great-works": "heat", "open-archive": "gear" };

const BUILDS: Readonly<Record<string, { readonly kind: "forest" | "city" | "building" | "reef"; readonly one: string; readonly many: string }>> = {
  "living-shores": { kind: "forest", one: "place in reach for one", many: "places in reach for one" }, "deep-woods": { kind: "forest", one: "place in reach for one", many: "places in reach for one" },
  "coral-gardens": { kind: "reef", one: "sea hex in reach", many: "sea hexes in reach" }, "harbour-cities": { kind: "city", one: "place in reach for one", many: "places in reach for one" }, "company-towns": { kind: "building", one: "place in reach for one", many: "places in reach for one" }
};
/** Breakthroughs that pay for what a House does, not for where it builds. */
const DEEDS: Readonly<Record<string, (game: Game) => { readonly text: string; readonly more: number }>> = {
  "great-works": (game) => { const steps = (game.houses[0]?.rating ?? RULES.startRating) - RULES.startRating; return { text: `You have ordered ${count(steps, "step")} so far.`, more: 4 }; },
  "open-archive": (game) => ({ text: `You have played ${count(game.houses[0]?.played.length ?? 0, "project")} so far.`, more: 4 })
};
/** Ground in reach and ground already held: a colony could go anywhere, so it is not counted. */
const nearby = (game: Game): readonly number[] => [...new Set([...reachOf(game, 0), ...[...game.hexes.keys()].filter((hex) => game.hexes[hex]?.owner === 0)])];
const placesFor = (game: Game, id: string): number => {
  const me = game.houses[0];
  const build = BUILDS[id];
  if (!me) return 0;
  if (!build) return game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "forest" && !hex.piece.grown).length;
  const trial = { ...me, breakthroughs: [id] };
  return nearby(game).filter((hex) => roomAt(game, 0, hex, build.kind) && breakthroughGain(game, trial, hex, build.kind === "reef" ? { reef: 0 } : { owner: 0, piece: { kind: build.kind } }) > 0).length;
};
/** Places that would suit it once the basins beside them fill. */
const placesLater = (game: Game, id: string): number => {
  const kind = BUILDS[id]?.kind;
  if (id === "coral-gardens") return [...reachOf(game, 0)].filter((hex) => game.hexes[hex]?.terrain === "land" && (game.hexes[hex]?.basin ?? -1) >= 0).length;
  if (kind === undefined || (id !== "living-shores" && id !== "harbour-cities")) return 0;
  return nearby(game).filter((hex) => roomAt(game, 0, hex, kind) && !byTheSea(game, hex) && neighbours(game.grid, hex).some((n) => (game.hexes[n]?.basin ?? -1) >= 0 && game.hexes[n]?.terrain === "land")).length;
};
/** What it could come to with a few more of the right things built, so a slow choice is not hidden behind a quick one. */
const couldReach = (game: Game, id: string): number => {
  const [me, entry, deed] = [game.houses[0], breakthroughOf(id), DEEDS[id]];
  if (!me || !entry) return 0;
  if (deed) return RULES.breakthroughAtOnce + deed(game).more;
  const woods = game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "forest").length;
  // A thick wood needs about four forests before the first one counts, then most new forests add one.
  const more = id === "deep-woods" ? Math.max(0, Math.min(6, woods + 5 - 4)) : id === "old-growth" ? Math.min(8, woods + 3) : Math.min(id === "harbour-cities" ? 2 : 5, placesFor(game, id) + placesLater(game, id));
  return RULES.breakthroughAtOnce + more * entry.each;
};
/** How much room the player has for this today: the seas still rise, so none yet is not never. */
const spotsText = (game: Game, id: string): string => {
  const me = game.houses[0];
  const build = BUILDS[id];
  if (!me) return "";
  const deed = DEEDS[id];
  if (deed) return deed(game).text;
  if (!build) { const young = game.hexes.filter((hex) => hex.owner === 0 && hex.piece?.kind === "forest" && !hex.piece.grown).length; return young ? `${count(young, "forest")} of yours can still grow wild.` : "None yet: plant forests first."; }
  const [fits, later] = [placesFor(game, id), placesLater(game, id)];
  const rising = later ? `${later} more as the sea rises.` : "";
  return fits ? `${count(fits, build.one, build.many)} today. ${rising}` : rising ? `No free place today, but ${later} once the sea rises.` : id === "deep-woods" ? breakthroughPoints(game, me, [id]) ? "" : "None yet: it starts paying at about 5 forests packed together." : id === "company-towns" ? breakthroughPoints(game, me, [id]) ? "More need free ground beside your city." : "None yet: it needs free ground beside your city." : "No room for it near you.";
};

/** One free choice out of three that changes how the player's map scores for the rest of the contest. */
export const breakthroughPanel = (game: Game, order: (action: Action) => void, close: () => void): HTMLElement => {
  const me = game.houses[0];
  const open = me ? breakthroughsFor(game, me) : [];
  const turn = 3 * (me?.breakthroughs.length ?? 0);
  const gone = game.breakthroughs.slice(turn, turn + 3).filter((id) => !open.includes(id)).map((id) => breakthroughOf(id)?.name ?? "");
  const names = me?.breakthroughs.map((id) => breakthroughOf(id)?.name) ?? [];
  return sheet("Choose a breakthrough", `Free, and yours to the end. Each is ${RULES.breakthroughAtOnce} points now, then pays for what you add from today.`, close,
    h("div", { class: "list" }, ...open.map((id) => {
      const entry = breakthroughOf(id);
      if (!me || !entry) return "";
      const takers = game.houses.filter((house) => house.id > 0 && house.breakthroughs.includes(id)).length;
      return h("button", { class: "act vision", onclick: () => order({ type: "adopt", breakthrough: id }) }, h("span", { class: "art life" }, icon(LOOKS[id] ?? "star")), h("span", {}, h("h3", {}, entry.name), h("small", {}, entry.text), h("strong", {}, `Could reach about ${couldReach(game, id)}. `), h("small", {}, spotsText(game, id)), h("small", { class: takers === RULES.breakthroughPlaces - 1 ? "scarce" : "" }, takers === 0 ? `Room for ${RULES.breakthroughPlaces} Houses.` : takers === RULES.breakthroughPlaces - 1 ? "Room for one more House." : `Room for ${RULES.breakthroughPlaces - takers} more Houses.`)));
    })),
    names.length > 0 && h("small", {}, `You already have ${names.join(" and ")}.`),
    h("small", {}, `${gone.length ? `${gone.join(" and ")} ${gone.length > 1 ? "are" : "is"} full: ${RULES.breakthroughPlaces} Houses have it. ` : ""}You can close this and look at your map first, but rivals choose tonight and each has room for only ${RULES.breakthroughPlaces} Houses.`));
};

/** The most a legacy can pay in this length of contest. */
const mostOf = (game: Game): number => RULES.legacyMost[lengthOf(game)];

/** The last day's gamble: the best-looking legacy is the one a stronger rival may want too. */
export const legacyPanel = (game: Game, order: (action: Action) => void, close: () => void, art: (id: string) => string): HTMLElement => {
  const me = game.houses[0];
  const early = !game.lastDay;
  const held = me?.pledged ? legaciesOf(game).find(({ id }) => id === me.legacy) : undefined;
  if (held) return sheet(`You have pledged ${held.name.replace("The ", "the ")}`, `${held.text}, up to ${mostOf(game)}. ${me ? legacyFull(game, me, held) : 0} now, counted again at the end, and ${RULES.pledgeBonus} more at the end if no rival with more leaves the same one.`, close, h("p", {}, "A pledge can't be changed."));
  return sheet(early ? "What will you be remembered for?" : "What will you be remembered for?", early ? "Pledge one now, or close this and choose on the last day." : "Choose one. Rivals choose in secret tonight.", close,
    betterLegacy(game) && h("p", { class: "tip" }, `${betterLegacy(game)?.name} looks better for you than your choice.`),
    h("p", {}, early ? `Pays at the end. It is counted from your map as it stands then, so losing what it counts still costs you. A rival with more can only take away the ${RULES.pledgeBonus} extra, never the rest. You can't change a pledge.` : game.kind.gentle ? `Gentle rivals never cut yours.` : `Full points, unless a rival with more of it leaves the same legacy. Then you get two thirds.`),
    h("div", { class: "list" }, ...legaciesOf(game).map((legacy) => {
      const mine = me ? legacyFull(game, me, legacy) : 0;
      const stronger = game.houses.filter((house) => house.id > 0 && legacyFull(game, house, legacy) > mine).sort((a, b) => legacyFull(game, b, legacy) - legacyFull(game, a, legacy)).map((house) => `${house.name.replace("House ", "")} ${legacyFull(game, house, legacy)}`);
      const chosen = me?.legacy === legacy.id;
      const changing = me?.legacy !== undefined && !chosen;
      const choose = () => order({ type: "legacy", legacy: legacy.id });
      const card = h("button", { class: "act legacy vision", pressed: chosen, ...(early || changing ? {} : { onclick: choose }) }, h("span", { class: "art" }, picture(art(`legacy-${legacy.id}`))), h("span", {}, h("h3", {}, `${early ? "Pledge " : ""}${legacy.name}: ${count(mine, "point")}${early ? " now" : ""}`), h("small", {}, `${legacy.text}, up to ${mostOf(game)}.`), mine > 0 && h("strong", { class: stronger.length ? "risk" : "sure" }, game.kind.gentle ? early ? "Kept in full." : "Paid in full." : stronger.length ? early ? `Kept in full, but ${stronger.slice(0, 2).join(" and ")}${stronger.length > 2 ? ` and ${stronger.length - 2} more` : ""} could take the bonus.` : `${sharedLegacy(mine)} if picked by a rival with more: ${stronger.slice(0, 3).join(", ")}${stronger.length > 3 ? ` and ${stronger.length - 3} more` : ""}.` : early ? "Nobody has more right now." : "Nobody has more, so this is certain unless one catches up tonight."), chosen && h("small", {}, "Your choice")));
      return early || changing ? twice(card, choose) : card;
    })));
};

/** A legacy that would very likely pay the player much more than the one they chose. */
export const betterLegacy = (game: Game): Legacy | undefined => {
  const me = game.houses[0];
  const mine = legaciesOf(game).find(({ id }) => id === me?.legacy);
  if (!me || !mine || me.pledged) return undefined;
  const worth = (legacy: Legacy): number => legacyFull(game, me, legacy) * (0.5 + legacyHope(game, me, legacy) / 2);
  const [best] = [...legaciesOf(game)].sort((a, b) => worth(b) - worth(a));
  return best && best !== mine && worth(best) >= worth(mine) + 3 ? best : undefined;
};

/** On the last day, what the player has chosen, and the way to change it. */
export const chosenLegacy = (game: Game, open: () => void): HTMLElement | undefined => {
  const me = game.houses[0];
  const mine = legaciesOf(game).find(({ id }) => id === me?.legacy);
  if (!me || !mine) return undefined;
  const better = betterLegacy(game);
  return h("button", { class: `charge race${better ? "" : " good"}`, onclick: open }, `${me.pledged ? "Pledged" : "Legacy"}: ${mine.name.replace("The ", "")} ${legacyFull(game, me, mine)}${better ? `. ${better.name.replace("The ", "").replace(/^./, (first) => first.toUpperCase())} could pay ${legacyFull(game, me, better)}` : me.pledged ? "" : ". Change?"}`);
};

/** The legacy that looks best for the player now, for the reminder on the main screen. */
export const legacyChip = (game: Game, open: () => void): HTMLElement | undefined => {
  const me = game.houses[0];
  if (!me || game.day < 4 || game.kind.gentle) return undefined;
  const [best] = legaciesOf(game).filter(({ id }) => !me.pledged || id === me.legacy).map((legacy) => ({ legacy, mine: legacyFull(game, me, legacy), rival: Math.max(...game.houses.slice(1).map((house) => legacyFull(game, house, legacy))) })).sort((a, b) => legacyHope(game, me, b.legacy) - legacyHope(game, me, a.legacy));
  return best && h("button", { class: `charge race${best.mine >= best.rival && best.mine > 0 ? " good" : ""}`, onclick: open }, `${me.pledged ? "Pledged" : "Legacy"}: ${best.legacy.name.replace("The ", "")}, ${count(best.mine, "point")} so far. Best rival ${best.rival}`);
};

/** Where the player stands for each legacy, so building towards one can start on day 1. */
export const legacyRows = (game: Game): readonly HTMLElement[] => legaciesOf(game).map((legacy) => {
  const me = game.houses[0];
  const best = [...game.houses].filter((house) => house.id > 0).sort((a, b) => legacyFull(game, b, legacy) - legacyFull(game, a, legacy))[0];
  return h("div", { class: "card" }, h("div", { class: "row" }, h("span", {}, me?.legacy === legacy.id && h("strong", {}, "Yours. "), `${legacy.name}. ${legacy.text}`), h("small", {}, `You ${me ? legacyFull(game, me, legacy) : 0}. ${best ? `${best.name.replace("House ", "")} ${legacyFull(game, best, legacy)}` : ""}.`)));
});

/** Everything this planet pays for, on one card, before the first order. */
export const planetCard = (game: Game, first: boolean, begin: () => void): HTMLElement => {
  const near = neighbourOf(game);
  const met = near && h("div", { class: "who" }, portrait(near.traitId, "glad"), h("p", {}, h("small", {}, `${leaderOf(near.traitId)}, ${near.name}. Your neighbour`), h("br", {}), `“${neighbourSays(near.traitId, "arrives")}”`));
  // A first contest starts with one thing to do; the prizes are introduced as they come up.
  if (first) return h("section", { class: "sheet", label: "This planet" },
    h("div", {}, h("h2", {}, "Bring this planet to life"), h("small", {}, "Everything you build scores points. The most points on the last day wins.")),
    met, h("p", {}, "Start by founding a city. Then plant forests right around it: each one scores twice there."),
    h("p", { class: "tip" }, `Race for prizes too, like the first to own many hexes. Standings shows them. On day ${breakthroughDays(game)[0]} comes a big choice.`),
    h("button", { class: "main", onclick: begin }, "Begin"));
  const part = (points: string, title: string, items: readonly string[]): HTMLElement => h("div", { class: "goalset" }, h("span", { class: "medal", style: "--medal:#ffd65c" }, points), h("div", {}, h("h3", {}, title), h("p", {}, `${items.map((item, i) => (i ? lowerFirst(item) : item)).join("; ")}.`)));
  return h("section", { class: "sheet tall", label: "This planet" },
    h("div", {}, h("h2", {}, "What this planet rewards"), h("small", {}, "It is different every time. You can find it again in Standings.")),
    met,
    part(`${RULES.milestonePoints}`, "Milestones, for the first to get there", milestonesOf(game).map(({ text }) => text)),
    part("?", pledgeDay(game) === Infinity ? "Your legacy: choose one on the last day" : "Your legacy: choose one on the last day, or pledge early for more", legaciesOf(game).map(({ text }) => text)),
    h("p", { class: "tip" }, `On day ${breakthroughDays(game)[0]} you choose a breakthrough that changes how your map scores. Until then: found a city, then plant forests around it.`),
    h("button", { class: "main", onclick: begin }, "Begin"));
};
