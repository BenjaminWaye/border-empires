import { projectOf, RULES } from "../rules/content.js";
import { CHARGES, MILESTONES, placeOf, standings, scoreOf } from "../rules/score.js";
import type { Game, GameEvent, Score } from "../rules/types.js";
import { count, h } from "./dom.js";
import { leaderOf, portrait, tauntOf, type Taunt } from "./faces.js";

export type Line = { readonly text: string; readonly tone?: "good" | "bad" };
type Quote = { readonly house: number; readonly kind: Taunt };

export const ordinal = (n: number): string => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const nameOf = (game: Game, id: number): string => (id === 0 ? "You" : game.houses[id]?.name ?? "Nobody");
const pieceName = (piece: { kind: string; project?: string } | undefined): string => (!piece ? "claim" : piece.project ? projectOf(piece.project).name.toLowerCase() : piece.kind);
const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

const PARTS: readonly { readonly key: Exclude<keyof Score, "total">; readonly name: string }[] = [
  { key: "rating", name: "planet" }, { key: "forests", name: "forests" }, { key: "cities", name: "cities" }, { key: "projects", name: "cards and goals" }, { key: "milestones", name: "milestone" }, { key: "awards", name: "awards" }
];
/** Where a House's points came from since yesterday morning: "+9: forests 3, cities 6". */
export const gainOf = (game: Game, id: number): { readonly total: number; readonly parts: string } => {
  const house = game.houses[id];
  const [now, before] = house && game.phase === "over" ? [scoreOf(game, house), game.dawn[id]] : [game.dawn[id], game.yesterday[id]];
  if (!now || !before) return { total: 0, parts: "" };
  // Awards join the totals on the last morning, so all of them are news that day and none are before it.
  const awards = game.phase === "over" ? now.awards - before.awards : now.awards * (game.lastDay ? 1 : 0);
  const changes = PARTS.map(({ key, name }) => ({ name, by: key === "awards" ? awards : now[key] - before[key] })).filter((part) => part.by !== 0).sort((a, b) => b.by - a.by);
  return { total: now.total - before.total, parts: changes.map((part) => `${part.name} ${part.by > 0 ? "+" : "−"}${Math.abs(part.by)}`).join(", ") };
};

const SHOWN = 4;
/** Losses come before other news, so the first few lines are the ones that matter. */
const weight = (line: Line): number => (line.text.startsWith("You gained") || line.text.startsWith("You lost") ? 0 : line.tone === "bad" ? 1 : line.tone === "good" ? 2 : 3);
export const linesOf = (game: Game, events: readonly GameEvent[]): { lines: Line[]; quote: Quote | undefined } => {
  const lines: Line[] = [];
  const quotes: Quote[] = [];
  const mine = gainOf(game, 0);
  if (mine.total !== 0) lines.push({ text: `You ${mine.total > 0 ? "gained" : "lost"} ${count(Math.abs(mine.total), "point")}: ${mine.parts}.`, tone: mine.total > 0 ? "good" : "bad" });
  for (const event of events) {
    if (event.type === "charge" && event.house === 0) lines.push({ text: `Daily goal met: ${CHARGES.find((charge) => charge.id === event.charge)?.text.toLowerCase()}.`, tone: "good" });
    if (event.type === "milestone") { lines.push({ text: `${nameOf(game, event.house)} won a milestone: ${lowerFirst(MILESTONES.find((m) => m.id === event.milestone)?.text ?? "")}.`, tone: event.house === 0 ? "good" : "bad" }); if (event.house > 0) quotes.push({ house: event.house, kind: "milestone" }); }
    if (event.type === "flooded" && event.owner === 0) { lines.push({ text: `${nameOf(game, event.by)} flooded your ${pieceName(event.lost)}.${event.refund ? ` ${count(event.refund, "coin")} came back.` : ""}`, tone: "bad" }); if (event.by > 0) quotes.unshift({ house: event.by, kind: "flooded" }); }
    if (event.type === "bought" && event.from === 0) { lines.push({ text: `${nameOf(game, event.house)} bought out your empty claim. You got ${RULES.buyout.coins} coins.`, tone: "bad" }); quotes.unshift({ house: event.house, kind: "bought" }); }
    if (event.type === "struck" && (event.target === 0 || event.house === 0)) {
      const { name, strike } = projectOf(event.project);
      const cost = strike?.coins ? `${strike.coins} coins` : `${strike?.manpower ?? 0} manpower`;
      const other = nameOf(game, event.house === 0 ? event.target : event.house);
      if (event.target === 0) lines.push(event.turned ? { text: `Your night watch turned ${other}'s ${name.toLowerCase()} back on them. They lose ${cost} today.`, tone: "good" } : { text: `${other} played ${name.toLowerCase()} against you: you lose ${cost} today.`, tone: "bad" });
      else lines.push(event.turned ? { text: `${other} was on watch and turned your ${name.toLowerCase()} back. You lose ${cost} today.`, tone: "bad" } : { text: `Your ${name.toLowerCase()} hit ${other}: they lose ${cost} today.`, tone: "good" });
      if (event.target === 0 && !event.turned) quotes.unshift({ house: event.house, kind: "struck" });
    }
    if (event.type === "outbid" && event.house === 0) {
      const gone = event.winner < 0;
      lines.push({ text: gone ? "One of your sealed orders couldn't go ahead, so you got it all back." : `${nameOf(game, event.winner)} beat you to a hex with a bid of ${count(event.bid, "coin")}. Your coins are back.`, tone: "bad" });
      if (!gone) quotes.push({ house: event.winner, kind: "outbid" });
    }
    if (event.type === "melted") lines.push({ text: `Polar ice melted: ${count(event.hexes.length, "new hex", "new hexes")} to build on.` });
  }
  const won = events.filter((e) => (e.type === "placed" || e.type === "bought") && e.house === 0).length - events.filter((e) => e.type === "bought" && e.house === 0).length;
  const taken = events.flatMap((e) => (e.type === "placed" && e.house === 0 ? [e.placement === "building" ? projectOf(e.project ?? "").name.toLowerCase() : e.placement === "buyout" ? "buyout" : e.placement] : []));
  if (won) lines.push({ text: `You won ${count(won, "sealed bid")}: ${taken.join(", ")}.`, tone: "good" });
  const victims = new Map<number, number>();
  for (const e of events) if (e.type === "flooded" && e.owner > 0 && e.by === 0) victims.set(e.owner, (victims.get(e.owner) ?? 0) + 1);
  if (victims.size) { lines.push({ text: `Your water took ${[...victims].map(([id, n]) => `${n} of ${nameOf(game, id)}'s`).join(" and ")}.`, tone: "good" }); const [first] = victims.keys(); if (first !== undefined) quotes.push({ house: first, kind: "hurt" }); }
  return { lines: lines.sort((a, b) => weight(a) - weight(b)), quote: quotes[0] };
};

/** What tonight could decide, so an ending or a lost milestone is never a surprise. */
const aheadOf = (game: Game): Line[] => {
  const lines: Line[] = [];
  const me = game.houses[0];
  const mine = gainOf(game, 0).total;
  const surging = game.houses.slice(1).map((house) => ({ house, gain: gainOf(game, house.id).total })).sort((a, b) => b.gain - a.gain)[0];
  if (surging && game.day > 3 && surging.gain >= 9 && surging.gain > mine + 3 && !game.lastDay) lines.push({ text: `Watch ${surging.house.name}: ${surging.gain} points yesterday, to your ${Math.max(0, mine)}.` });
  const left = (["temperature", "oxygen", "oceans"] as const).map((meter) => ({ steps: game.goals[meter] - game.meters[meter], pace: Math.max(1.2, game.meters[meter] / Math.max(1, game.day - 1)) }));
  if (!game.lastDay && Math.max(...left.map(({ steps, pace }) => steps / pace)) <= 1.4) lines.push({ text: "The planet could come alive tonight. If it does, tomorrow is the last day." });
  for (const milestone of MILESTONES) {
    if (game.milestones[milestone.id]) continue;
    const near = game.houses.filter((house) => house.id > 0 && milestone.target - milestone.progress(game, house) === 1);
    const missing = me ? milestone.target - milestone.progress(game, me) : 9;
    if (missing === 1) lines.push({ text: `You are 1 away from a milestone: ${lowerFirst(milestone.text)}.`, tone: "good" });
    else if (near.length && missing <= 3) lines.push({ text: `${near.length === 1 ? `${near[0]?.name} is` : `${near.length} Houses are`} 1 away from a milestone: ${lowerFirst(milestone.text)}. You need ${missing}.` });
  }
  return lines.slice(0, 3);
};

export const morningReport = (game: Game, events: readonly GameEvent[], begin: () => void): HTMLElement => {
  const { lines, quote } = linesOf(game, events);
  const table = standings(game);
  const place = placeOf(game.dawn, 0);
  const rival = table.find((entry) => entry.house.id > 0);
  const gap = (game.dawn[0]?.total ?? 0) - (rival?.score.total ?? 0);
  const news = gainOf(game, rival?.house.id ?? 1);
  const speaker = quote ?? (gap < 0 && rival ? { house: rival.house.id, kind: "leading" as const } : undefined);
  const trait = game.houses[speaker?.house ?? 0]?.traitId ?? "";
  const list = (items: readonly Line[]): HTMLElement => h("ul", {}, ...items.map((line) => h("li", { class: line.tone ?? "" }, line.text)));
  return h("section", { class: "sheet", label: "Morning report" },
    h("div", {}, h("h2", {}, game.lastDay ? "The planet is alive. This is the last day." : `Day ${game.day}`), h("small", {}, gap > 0 ? `You lead by ${count(gap, "point")}.` : gap === 0 ? `You share the lead with ${rival?.house.name}.` : `You are ${ordinal(place)}, ${count(-gap, "point")} behind ${rival?.house.name}.`)),
    list(lines.length ? lines.slice(0, SHOWN) : [{ text: "A quiet night. Nothing of yours changed." }]),
    speaker && h("div", { class: "who" }, portrait(trait, speaker.kind === "hurt" ? "cross" : "glad"), h("p", {}, h("small", {}, leaderOf(trait)), h("br", {}), `“${tauntOf(speaker.kind, game.day + speaker.house * 3)}”`)),
    list(aheadOf(game)),
    (lines.length > SHOWN || news.total > 0) && h("details", {}, h("summary", {}, "More from the night"), list([...lines.slice(SHOWN), ...(rival && news.total > 0 ? [{ text: `${gap >= 0 ? "Closest rival" : "Leader"} ${rival.house.name} gained ${news.total}: ${news.parts}.` }] : [])])),
    h("button", { class: "main", onclick: begin }, game.lastDay ? "Make it count" : "Start the day"));
};
