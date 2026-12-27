import { projectOf, RULES } from "../rules/content.js";
import { CHARGES, MILESTONES, milestonesOf, awardsOf, awardPoints, dawnPlace, firmOf, standings, scoreOf } from "../rules/score.js";
import type { Game, GameEvent, Score } from "../rules/types.js";
import { endText } from "./endClock.js";
import { LEGACIES } from "../rules/visions.js";
import { likelyEnd } from "../rules/ai.js";
import { poursUntilFlood } from "../rules/engine.js";
import { coachFor } from "./coach.js";
import { raceBars } from "./race.js";
import { breakthroughOf } from "../rules/visions.js";
import { count, h, lowerFirst, unfold } from "./dom.js";
import { leaderOf, portrait, tauntOf, type Taunt } from "./faces.js";

export type Line = { readonly text: string; readonly tone?: "good" | "bad"; /** Who has something to say about it. */ readonly quote?: Quote };
type Quote = { readonly house: number; readonly kind: Taunt };

export const ordinal = (n: number): string => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const nameOf = (game: Game, id: number): string => (id === 0 ? "You" : game.houses[id]?.name ?? "Nobody");
const pieceName = (piece: { kind: string; project?: string } | undefined): string => (!piece ? "claim" : piece.project ? projectOf(piece.project).name.toLowerCase() : piece.kind);

const PARTS: readonly { readonly key: Exclude<keyof Score, "total">; readonly name: string }[] = [
  { key: "rating", name: "planet" }, { key: "forests", name: "forests and reefs" }, { key: "cities", name: "cities" }, { key: "projects", name: "cards and goals" }, { key: "milestones", name: "milestone" }, { key: "breakthroughs", name: "breakthroughs" }, { key: "places", name: "places" }, { key: "awards", name: "awards" }, { key: "legacy", name: "legacy" }
];
/** Where a House's points came from since yesterday morning: "+9: forests 3, cities 6". */
export const gainOf = (game: Game, id: number, awards = true): { readonly total: number; readonly parts: string } => {
  const house = game.houses[id];
  const [now, before] = house && game.phase === "over" ? [scoreOf(game, house), game.dawn[id]] : [game.dawn[id], game.yesterday[id]];
  if (!now || !before) return { total: 0, parts: "" };
  const changes = PARTS.map(({ key, name }) => ({ key, name, by: now[key] - before[key] })).filter((part) => part.by !== 0 && (awards || part.key !== "awards")).sort((a, b) => b.by - a.by);
  return { total: changes.reduce((sum, part) => sum + part.by, 0), parts: changes.map((part) => `${part.name} ${part.by > 0 ? "+" : "−"}${Math.abs(part.by)}`).join(", ") };
};

const SHOWN = 1;
const MOST_SHOWN = 2;
/** Every loss is on the card itself, up to a point: a total that drops without a reason feels like a cheat. */
const shownOf = (lines: readonly Line[]): number => Math.min(MOST_SHOWN, Math.max(SHOWN, lines.filter((line) => weight(line) < 2).length));
/** Losses come before other news, so the first few lines are the ones that matter. */
const weight = (line: Line): number => (line.text.startsWith("You gained") || line.text.startsWith("You lost") ? 0 : line.tone === "bad" ? (/(won|shared) a milestone/.test(line.text) ? 2.5 : 1) : line.tone === "good" ? (/^You(r water|r night watch| took over| b(lacked|urned))/.test(line.text) ? 1.8 : 2) : 3);
export const linesOf = (game: Game, events: readonly GameEvent[]): { lines: Line[]; quote: Quote | undefined } => {
  const lines: Line[] = [];
  /** Ties a rival's words to the line just written, so nobody is quoted about something the card doesn't show. */
  const quoteLast = (house: number, kind: Taunt): void => { const line = lines.pop(); if (line) lines.push({ ...line, quote: { house, kind } }); };
  // Until the end awards are only held, never owned, so a change of hands is news and not a loss of points.
  const mine = gainOf(game, 0, game.phase === "over");
  const me = game.houses[0];
  if (mine.total !== 0) lines.push({ text: `You ${mine.total > 0 ? "gained" : "lost"} ${count(Math.abs(mine.total), "point")}: ${mine.parts}.`, tone: mine.total > 0 ? "good" : "bad" });
  const fell = (game.yesterday[0]?.awards ?? 0) - (game.dawn[0]?.awards ?? 0);
  if (game.phase !== "over" && fell >= 3) {
    const lost = events.flatMap((event) => (event.type === "award" && event.house === 0 && event.to < event.from ? awardsOf(game).filter(({ id }) => id === event.award).map(({ text }) => lowerFirst(text)) : []));
    lines.push({ text: `Awards you hold are worth ${fell} less than yesterday${lost.length ? `: rivals caught up on ${[...new Set(lost)].join(" and ")}` : ""}. Take them back before the end.`, tone: "bad" });
  }
  const again = game.phase === "over" ? "" : " You can grow it again.";
  for (const event of events) {
    if (event.type === "charge" && event.house === 0) lines.push({ text: `Daily goal met: ${CHARGES.find((charge) => charge.id === event.charge)?.text.toLowerCase()}.`, tone: "good" });
    if (event.type === "milestone" && event.house > 0 && !event.late) { lines.push({ text: `${nameOf(game, event.house)} ${event.shared ? "shared" : "won"} a milestone: ${lowerFirst(MILESTONES.find((m) => m.id === event.milestone)?.text ?? "")}.`, tone: "bad" }); if (!events.some((other) => other.type === "milestone" && other.milestone === event.milestone && other.house === 0)) quoteLast(event.house, "milestone"); }
    if (event.type === "flooded" && event.owner === 0) { lines.push({ text: `${event.by < 0 ? "The rising sea" : nameOf(game, event.by)} flooded your ${pieceName(event.lost)}.${event.lost?.kind === "forest" ? " It is a reef now: it still scores 1, and you saved 4 plants." : ""}${event.refund ? ` ${count(event.refund, "coin")} came back.` : ""}`, tone: "bad" }); if (event.by > 0) quoteLast(event.by, "flooded"); }
    if (event.type === "bought" && event.from === 0) { lines.push({ text: event.piece ? `${nameOf(game, event.house)} took over your ${pieceName(event.piece)}: they had it half surrounded. You got ${Math.floor(RULES.takeover.coins / 2)} coins. Forests grown wild can't be taken.` : `${nameOf(game, event.house)} bought out your empty claim. You got ${RULES.buyout.coins} coins.`, tone: "bad" }); quoteLast(event.house, "bought"); }
    if (event.type === "pledged" && event.house > 0) lines.push({ text: `${nameOf(game, event.house)} has pledged its legacy: ${lowerFirst(LEGACIES.find(({ id }) => id === event.legacy)?.name ?? "")}.` });
    if (event.type === "bought" && event.house === 0 && event.piece) lines.push({ text: `You took over a ${pieceName(event.piece)} of ${nameOf(game, event.from)}.`, tone: "good" });
    if (event.type === "struck" && (event.target === 0 || event.house === 0)) {
      const { name, strike } = projectOf(event.project);
      const cost = event.points ? `${event.points} points` : `${event.coins ?? strike?.coins ?? 0} coins`;
      const other = nameOf(game, event.house === 0 ? event.target : event.house);
      if (event.target === 0) lines.push(event.turned ? { text: `Your night watch turned ${other}'s ${name.toLowerCase()} back on them. They lose ${cost} today.`, tone: "good" } : { text: `${other} played ${name.toLowerCase()} against you: you lose ${cost} today.`, tone: "bad" });
      else lines.push(event.turned ? { text: `${other} was on watch and turned your ${name.toLowerCase()} back. You lose ${cost} today.`, tone: "bad" } : { text: `Your ${name.toLowerCase()} hit ${other}: they lose ${cost} today.`, tone: "good" });
      if (event.target === 0 && !event.turned) quoteLast(event.house, dawnPlace(game, 0, game.yesterday) === 1 ? "leader" : "struck");
    }
    if (event.type === "raided" && event.target === 0) {
      lines.push(event.turned ? { text: `Your night watch stopped ${nameOf(game, event.house)} at your ${event.kind}.`, tone: "good" } : { text: event.kind === "city" ? `${nameOf(game, event.house)} blacked out your arcology: ${RULES.growCity.points} points gone.${again}` : `${nameOf(game, event.house)} burned your wild forest back: ${RULES.growForest.points} points gone.${again}`, tone: "bad" });
      if (!event.turned) quoteLast(event.house, "burned");
    }
    if (event.type === "raided" && event.house === 0) lines.push(event.turned ? { text: `${nameOf(game, event.target)} was on watch, so your raid came to nothing.`, tone: "bad" } : { text: `You ${event.kind === "city" ? "blacked out an arcology" : "burned a wild forest"} of ${nameOf(game, event.target)}: they lost ${event.kind === "city" ? RULES.growCity.points : RULES.growForest.points} points.`, tone: "good" });
    if (event.type === "outbid" && event.house === 0) {
      const gone = event.winner < 0;
      lines.push({ text: gone ? `Your sealed ${event.placement} couldn't go ahead: ${event.placement === "city" ? "another House founded a city on or beside that hex first" : "that hex was built on or changed hands first"}. You got your coins and your bid back.` : `${nameOf(game, event.winner)} beat you to a hex with a bid of ${count(event.bid, "coin")}. Your coins are back.`, tone: "bad" });
      if (!gone) quoteLast(event.winner, "outbid");
    }
    if (event.type === "melted") lines.push({ text: `Polar ice melted: ${count(event.hexes.length, "new hex", "new hexes")} to build on.` });
  }
  const lapsed = events.filter((event) => event.type === "lapsed" && event.house === 0).length;
  if (lapsed) lines.push({ text: `${count(lapsed, "empty claim")} of yours ran out. Claims last ${RULES.claimNights} nights unless you build.`, tone: "bad" });
  const won = events.filter((e) => (e.type === "placed" || e.type === "bought") && e.house === 0).length - events.filter((e) => e.type === "bought" && e.house === 0).length;
  const taken = events.flatMap((e) => (e.type === "placed" && e.house === 0 ? [e.placement === "building" ? projectOf(e.project ?? "").name.toLowerCase() : e.placement === "buyout" ? "buyout" : e.placement] : []));
  if (won) lines.push({ text: `You won ${count(won, "sealed bid")}: ${taken.join(", ")}.`, tone: "good" });
  const victims = new Map<number, number>();
  for (const e of events) if (e.type === "flooded" && e.owner > 0 && e.by === 0) victims.set(e.owner, (victims.get(e.owner) ?? 0) + 1);
  for (const event of events) if (event.type === "award" && event.house === 0 && event.to < event.from) {
    const award = awardsOf(game).find(({ id }) => id === event.award);
    if (!award || !me) continue;
    const [mine, now] = [award.progress(game, me), (id: number): number => { const house = game.houses[id]; return house ? award.progress(game, house) : 0; }];
    // The House that moved is the one whose own share of this award went up; a leader who stood still took nothing.
    const movers = events.flatMap((other) => (other.type === "award" && other.award === event.award && other.house > 0 && other.to > other.from && now(other.house) >= mine ? [other.house] : [])).sort((a, b) => now(b) - now(a));
    const by = movers[0] ?? game.houses.filter(({ id }) => id > 0 && now(id) >= mine).sort((a, b) => now(b.id) - now(a.id))[0]?.id;
    if (by !== undefined) lines.push({ text: `${nameOf(game, by)} ${now(by) === mine ? "caught" : "passed"} you for an award, ${lowerFirst(award.text)}: ${now(by)} to your ${mine}. ${game.phase === "over" ? `${count(event.from - event.to, "point")} gone.` : "Pass them again before the end to win it."}`, ...(game.phase === "over" ? { tone: "bad" as const } : {}) });
  }
  if (me?.relief) lines.push({ text: `Relief ships brought you ${count(me.relief, "coin")} to help you catch up.`, tone: "good" });
  if (victims.size) { lines.push({ text: `Your water took ${[...victims].map(([id, n]) => `${n} of ${nameOf(game, id)}'s hexes`).join(" and ")}.`, tone: "good" }); const [first] = victims.keys(); if (first !== undefined) quoteLast(first, "hurt"); }
  const sorted = lines.sort((a, b) => weight(a) - weight(b));
  return { lines: sorted, quote: sorted.slice(0, shownOf(sorted)).find((line) => line.quote)?.quote };
};

const WHY: Partial<Record<keyof Score, string>> = {
  cities: "Mostly cities: each scores 1 for every forest touching it, whoever planted it.",
  forests: "Mostly forests: each scores 1, or 3 once it grows wild.",
  projects: "Mostly scoring projects.",
  rating: "Mostly planet steps: each one you order scores 1.",
  milestones: "Mostly a milestone, which pays 5.",
  breakthroughs: "Mostly a breakthrough, which made what they own score more.",
  places: "Mostly a new place: a town, wood or lagoon that scores by standing together.",
  awards: "Mostly awards they now lead: 5 points each if they hold them to the end."
};
/** The main reason a House gained points yesterday, in words a new player can copy. */
const whyOf = (game: Game, id: number): string => {
  const [now, before] = [game.dawn[id], game.yesterday[id]];
  if (!now || !before) return "";
  const parts = PARTS.filter(({ key }) => key !== "awards").map(({ key, name }) => ({ key, name, by: now[key] - before[key] })).filter(({ by }) => by > 0).sort((a, b) => b.by - a.by);
  const [top, next] = parts;
  if (top && next && next.by >= 4) return `${parts.slice(0, 3).map(({ name, by }) => `${name} +${by}`).join(", ")}.`.replace(/^./, (first) => first.toUpperCase());
  if (top?.key === "breakthroughs") return `${game.houses[id]?.breakthroughs.map((name) => breakthroughOf(name)?.name.toLowerCase()).join(" and ")} paid ${top.by} of them.`.replace(/^./, (first) => first.toUpperCase());
  return (top && WHY[top.key]) ?? "";
};

const BEHIND: Partial<Record<keyof Score, string>> = { cities: "cities ringed with forests", forests: "forests and reefs", projects: "scoring projects and goals", rating: "planet steps", breakthroughs: "their breakthroughs" };
/** What the leader does better than the player, as something to copy. */
const leadersEdge = (game: Game): Line[] => {
  const [me, first] = [game.dawn[0], standings(game)[0]];
  if (!me || !first || first.house.id === 0 || game.day < 4) return [];
  const [edge] = (Object.keys(BEHIND) as (keyof Score)[]).map((key) => ({ key, by: first.score[key] - me[key] })).sort((a, b) => b.by - a.by);
  return edge && edge.by >= 3 ? [{ text: `${first.house.name} leads mostly through ${BEHIND[edge.key]}: ${first.score[edge.key]} points to your ${me[edge.key]}.` }] : [];
};

/** What tonight could decide, so an ending or a lost milestone is never a surprise. */
const aheadOf = (game: Game): Line[] => {
  const lines: Line[] = [];
  const me = game.houses[0];
  const mine = gainOf(game, 0, false).total;
  const surging = game.houses.slice(1).map((house) => ({ house, gain: gainOf(game, house.id, false).total })).sort((a, b) => b.gain - a.gain)[0];
  if (surging && game.day > 3 && surging.gain >= 9 && surging.gain > mine + 3) lines.push({ text: `${surging.house.name} made ${surging.gain} points yesterday, to your ${Math.max(0, mine)}. ${whyOf(game, surging.house.id)}` });
  if (game.lastDay) {
    lines.push({ text: `The World fair is open in Projects. ${RULES.fairPoints} points for the biggest bid, ${RULES.fairSecond} for the second.${me?.guarded || game.kind.gentle ? "" : " Rivals can still burn a wild forest or black out an arcology: a night watch stops them."}` });
  }
  const wet = game.hexes.flatMap((hex, i) => (!game.kind.gentle && hex.owner === 0 && hex.piece && hex.piece.kind !== "afc" && poursUntilFlood(game, i) > 0 && poursUntilFlood(game, i) <= RULES.poursPerNight ? [`${pieceName(hex.piece)} in ${game.basins[hex.basin]?.name}`] : []));
  if (wet.length && !game.lastDay) lines.unshift({ text: `Tonight's water could flood your ${wet.join(" and ")}. A levee keeps a hex dry.`, tone: "bad" });
  for (const milestone of milestonesOf(game)) {
    if (game.milestones[milestone.id]) continue;
    const near = game.houses.filter((house) => house.id > 0 && milestone.target - milestone.progress(game, house) === 1);
    const missing = me ? milestone.target - milestone.progress(game, me) : 9;
    if (missing === 1) lines.unshift({ text: `${near.length ? `${near.length === 1 ? `${near[0]?.name} is` : `${near.length} Houses are`} also 1 away. ` : ""}You are 1 away from a milestone: ${lowerFirst(milestone.text)}.`, tone: "good" });
    else if (near.length && missing <= 3) lines.unshift({ text: `${near.length === 1 ? `${near[0]?.name} is` : `${near.length} Houses are`} 1 away from a milestone: ${lowerFirst(milestone.text)}. You need ${missing}.` });
  }
  for (const award of awardsOf(game)) {
    if (!me || game.day < 4 || awardPoints(game, me, award) < RULES.awardTie) continue;
    const mineNow = award.progress(game, me);
    const close = game.houses.find((house) => house.id > 0 && mineNow - award.progress(game, house) <= (game.lastDay ? 2 : 1));
    if (close) { lines.push({ text: `${close.name} could take an award from you tonight: ${lowerFirst(award.text)}. You have ${mineNow}, they have ${award.progress(game, close)}.` }); if (!game.lastDay) break; }
  }
  // One line about whoever is ahead is enough: what the leader does well, or else who had a big day.
  const edge = game.lastDay ? [] : leadersEdge(game);
  return [...edge, ...lines.filter(({ text }) => edge.length === 0 || !text.includes("points yesterday, to your"))].slice(0, 2);
};

/** A medal when awards brought you more points than yesterday, naming the ones you lead. */
const awardGain = (game: Game): readonly HTMLElement[] => {
  const me = game.houses[0];
  const gain = (game.dawn[0]?.awards ?? 0) - (game.yesterday[0]?.awards ?? 0);
  if (!me || gain <= 0) return [];
  const alone = awardsOf(game).some((award) => awardPoints(game, me, award) === RULES.awardPoints[0]);
  const leads = awardsOf(game).filter((award) => awardPoints(game, me, award) >= (alone ? RULES.awardPoints[0] : RULES.awardTie)).map((award) => lowerFirst(award.text));
  return [h("div", { class: "prize" }, h("span", { class: "medal", style: "--medal:#a8e05f" }, `+${gain}`), h("p", {}, h("strong", {}, leads.length ? (alone ? "You are winning an award" : "You are level for an award") : "Second for an award"), h("br", {}), leads.length ? `${leads.join(", ")}. Paid at the end if you still lead.` : "Take the lead for more points."))];
};

/** Milestones you won last night get a medal of their own. */
const prizesOf = (events: readonly GameEvent[]): readonly { readonly name: string; readonly text: string; readonly points: number }[] => events.flatMap((event) => (event.type === "milestone" && event.house === 0 ? MILESTONES.filter((entry) => entry.id === event.milestone).map((entry) => ({ ...entry, points: event.late ? RULES.followerPoints : event.shared ? RULES.milestoneTie : RULES.milestonePoints })) : []));

/** The rival who came closest to a milestone the player just took. */
const sorest = (game: Game, events: readonly GameEvent[]): Quote | undefined => {
  const won = events.find((event) => event.type === "milestone" && event.house === 0 && !event.late && !event.shared);
  const goal = MILESTONES.find(({ id }) => won?.type === "milestone" && id === won.milestone);
  const [next] = goal ? [...game.houses].filter(({ id }) => id > 0).sort((a, b) => goal.progress(game, b) - goal.progress(game, a)) : [];
  return next && { house: next.id, kind: "beaten" };
};

export const morningReport = (game: Game, events: readonly GameEvent[], begin: () => void): HTMLElement => {
  const { lines, quote } = linesOf(game, events);
  const table = standings(game);
  const place = dawnPlace(game, 0);
  const rival = table.find((entry) => entry.house.id > 0);
  const gap = (game.dawn[0] ? firmOf(game.dawn[0]) : 0) - (rival ? firmOf(rival.score) : 0);
  const early = game.dawn.map(firmOf);
  const spread = Math.max(...early) - Math.min(...early);
  const news = gainOf(game, rival?.house.id ?? 1);
  const speaker = quote ?? sorest(game, events) ?? (gap < 0 && rival ? { house: rival.house.id, kind: "leading" as const } : undefined);
  const trait = game.houses[speaker?.house ?? 0]?.traitId ?? "";
  const first = game.lastDay ? 1 : shownOf(lines);
  const ahead = aheadOf(game);
  const list = (items: readonly Line[]): HTMLElement => h("ul", {}, ...items.map((line) => h("li", { class: line.tone ?? "" }, line.text)));
  return h("section", { class: "sheet", label: "Morning report" },
    h("div", {}, h("h2", {}, game.lastDay ? "The planet is alive. This is the last day." : `Day ${game.day}`), h("small", {}, game.day <= 3 && gap < 0 ? `It is early: everyone is within ${count(spread, "point")}.` : gap > 0 ? `You lead by ${count(gap, "point")}.` : gap === 0 ? `You share the lead with ${rival?.house.name}.` : `You are ${ordinal(place)}, ${count(-gap, "point")} behind ${rival?.house.name}.`)),
    ...awardGain(game),
    ...prizesOf(events).map(({ name, text, points }) => h("div", { class: "prize" }, h("span", { class: "medal", style: "--medal:#ffd65c" }, `+${points}`), h("p", {}, h("strong", {}, name), h("br", {}), `Milestone ${points === RULES.milestonePoints ? "won" : points === RULES.milestoneTie ? "shared" : "reached"}: ${lowerFirst(text)}`))),
    list(lines.length ? lines.slice(0, first) : [{ text: "A quiet night. Nothing of yours changed." }]),
    speaker && h("div", { class: "who" }, portrait(trait, speaker.kind === "hurt" || speaker.kind === "beaten" ? "cross" : "glad"), h("p", {}, h("small", {}, leaderOf(trait)), h("br", {}), `“${tauntOf(speaker.kind, game.day, trait, speaker.house)}”`)),
    !game.lastDay && likelyEnd(game) <= game.day + 1 && h("p", { class: "tip" }, h("strong", {}, "Tomorrow is probably the last day."), " Forests planted today can still grow wild tomorrow. Forests planted tomorrow can't."),
    game.lastDay && raceBars(game, { few: 4, threats: true }),
    game.lastDay && h("small", {}, "What each rival could still gain is on the right."),
    list(ahead.slice(0, 1)),
    coachFor(game) !== undefined && ahead.length === 0 && h("p", { class: "tip" }, coachFor(game)),
    (lines.length > first || ahead.length > 1 || news.total > 0) && unfold("More from the night", h("small", {}, game.day >= 4 ? endText(game) : ""), list([...lines.slice(first), ...ahead.slice(1), ...(rival && news.total > 0 ? [{ text: `${gap >= 0 ? "Closest rival" : "Leader"} ${rival.house.name} gained ${news.total}: ${news.parts}.` }] : [])])),
    h("button", { class: "main", onclick: begin }, game.lastDay ? "Make it count" : "Start the day"));
};
