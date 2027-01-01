import { justOpened } from "../rules/locks.js";
import { atRisk } from "../rules/risk.js";
import { foreseen, tonight } from "../rules/foresee.js";
import { nightsLeft } from "../rules/ground.js";
import { wondersLeft } from "../rules/wonders.js";
import { raidNews, raidWords } from "./raids.js";
import { leadWithBonuses } from "../rules/threat.js";
import { isWonder, projectOf, RULES } from "../rules/content.js";
import { placesOf } from "../rules/places.js";
import { atLand, markFor, openPlots, plotCost, plotsTonight } from "../rules/plots.js";
import { intentToday } from "../rules/intents.js";
import { standTarget } from "../rules/stands.js";
import { greatTonight, guardCost } from "../rules/rivalry.js";
import { CHARGES, MILESTONES, milestonesOf, dawnPlace, standings, scoreOf } from "../rules/score.js";
import type { Action, Game, GameEvent, House, Score } from "../rules/types.js";
import { endText } from "./endClock.js";
import { LEGACIES } from "../rules/visions.js";
import { likelyEnd } from "../rules/ai.js";
import { check, poursUntilFlood } from "../rules/engine.js";
import { coachFor } from "./coach.js";
import { raceBars } from "./race.js";
import { breakthroughOf } from "../rules/visions.js";
import { count, h, lowerFirst, unfold, withArticle } from "./dom.js";
import { giftWords, leaderOf, portrait, tauntOf, type Taunt } from "./faces.js";

export type Line = { readonly text: string; readonly tone?: "good" | "bad"; /** Who has something to say about it. */ readonly quote?: Quote };
type Quote = { readonly house: number; readonly kind: Taunt };

export const ordinal = (n: number): string => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;
const nameOf = (game: Game, id: number): string => (id === 0 ? "You" : game.houses[id]?.name ?? "Nobody");
const pieceName = (piece: { kind: string; project?: string } | undefined): string => (!piece ? "claim" : piece.project ? projectOf(piece.project).name.toLowerCase() : piece.kind);

export const PARTS: readonly { readonly key: Exclude<keyof Score, "total">; readonly name: string }[] = [
  { key: "rating", name: "planet" }, { key: "forests", name: "forests and reefs" }, { key: "cities", name: "cities" }, { key: "projects", name: "cards and goals" }, { key: "milestones", name: "milestone" }, { key: "breakthroughs", name: "breakthroughs" }, { key: "places", name: "places and wonders" }, { key: "legacy", name: "legacy" }
];
/** Where a House's points came from since yesterday morning: "+9: forests 3, cities 6". */
export const gainOf = (game: Game, id: number): { readonly total: number; readonly parts: string } => {
  const house = game.houses[id];
  const [now, before] = house && game.phase === "over" ? [scoreOf(game, house), game.dawn[id]] : [game.dawn[id], game.yesterday[id]];
  if (!now || !before) return { total: 0, parts: "" };
  const changes = PARTS.map(({ key, name }) => ({ key, name, by: now[key] - before[key] })).filter((part) => part.by !== 0).sort((a, b) => b.by - a.by);
  return { total: changes.reduce((sum, part) => sum + part.by, 0), parts: changes.map((part) => `${part.name} ${part.by > 0 ? "+" : "−"}${Math.abs(part.by)}`).join(", ") };
};

const SHOWN = 1;
const MOST_SHOWN = 3;
/** Every loss is on the card itself, up to a point: a total that drops without a reason feels like a cheat. */
/** What a morning opens with: the points gained, what was lost, and at most one piece of good news. The rest is a tap away. */
export const briefly = (lines: readonly Line[], busy: boolean): { readonly shown: readonly Line[]; readonly rest: readonly Line[] } => {
  const must = lines.filter((line) => weight(line) <= 1 && (line.tone === "bad" || /^(You (gained|lost|can now play)|Relief ships|Your coins at work)/.test(line.text))).slice(0, MOST_SHOWN + 1);
  const extra = busy || must.length > 2 ? [] : lines.filter((line) => !must.includes(line)).slice(0, 1);
  const shown = [...must, ...extra];
  return { shown, rest: lines.filter((line) => !shown.includes(line)) };
};
const shownOf = (lines: readonly Line[]): number => Math.min(MOST_SHOWN, Math.max(SHOWN, lines.filter((line) => weight(line) < 2).length));
/** Losses come before other news, so the first few lines are the ones that matter. */
const weight = (line: Line): number => (line.tone === "bad" && / took over your | of yours: /.test(line.text) ? -1 : line.text.startsWith("You gained") || line.text.startsWith("You lost") ? 0 : line.tone === "bad" ? (/(won|shared) a milestone/.test(line.text) ? 2.5 : 1) : line.tone === "good" ? (/^You won the /.test(line.text) ? 0.5 : /^You won .* secret bid/.test(line.text) ? 1.5 : /^You(r water|r night watch| took over| b(lacked|urned))/.test(line.text) ? 1.8 : 2) : 3);
const worthOf = (piece: { readonly kind: string; readonly project?: string }): string => { const points = piece.project ? projectOf(piece.project).points ?? 0 : 0; return points ? ` You lose ${count(points, "point")}, and they gain ${points === 1 ? "it" : "them"}.` : ""; };
export const linesOf = (game: Game, events: readonly GameEvent[]): { lines: Line[]; quote: Quote | undefined } => {
  const lines: Line[] = [];
  /** Ties a rival's words to the line just written, so nobody is quoted about something the card doesn't show. */
  const quoteLast = (house: number, kind: Taunt): void => { const line = lines.pop(); if (line) lines.push({ ...line, quote: { house, kind } }); };
  const own = game.houses[0];
  if (own) for (const { project, meter, at } of justOpened(game, own)) lines.push({ text: `You can now play ${project.name}: ${meter === "temperature" ? "warmth" : meter} has reached ${Math.round(at * 100)}%.`, tone: "good" });
  const mine = gainOf(game, 0);
  const me = game.houses[0];
  if (mine.total !== 0) lines.push({ text: `You ${mine.total > 0 ? "gained" : "lost"} ${count(Math.abs(mine.total), "point")}: ${mine.parts}.`, tone: mine.total > 0 ? "good" : "bad" });
  const again = game.phase === "over" ? "" : " You can grow it again.";
  for (const event of events) {
    if (event.type === "charge" && event.house === 0) lines.push({ text: `Daily goal met: ${CHARGES.find((charge) => charge.id === event.charge)?.text.toLowerCase()}.`, tone: "good" });
    if (event.type === "great") lines.push(event.house === 0 ? { text: `You won the ${projectOf(event.project).name} for ${event.bid} coins. ${projectOf(event.project).text}`, tone: "good" } : event.mine > 0 ? { text: `${nameOf(game, event.house)} won the ${projectOf(event.project).name} with ${event.bid} coins, to your ${event.mine}.${event.bid === event.mine ? " Ties go to whoever has fewer planet points." : ""} Your coins came back${event.second ? `, with ${RULES.greatSecond} points for second place` : ""}.`, tone: "bad" } : { text: `${nameOf(game, event.house)} won the ${projectOf(event.project).name} with ${event.bid} coins.` });
    if (event.type === "milestone" && event.house > 0 && !event.late) { lines.push({ text: `${nameOf(game, event.house)} ${event.shared ? "shared" : "won"} a milestone: ${lowerFirst(MILESTONES.find((m) => m.id === event.milestone)?.text ?? "")}.`, tone: "bad" }); if (!events.some((other) => other.type === "milestone" && other.milestone === event.milestone && other.house === 0)) quoteLast(event.house, "milestone"); }
    if (event.type === "flooded" && event.owner === 0) { lines.push({ text: `${event.by < 0 ? "The rising sea" : nameOf(game, event.by)} flooded your ${pieceName(event.lost)}.${event.lost?.kind === "forest" ? " It is a reef now: it still scores 1, and you saved 4 plants." : ""}${event.refund ? ` ${count(event.refund, "coin")} came back.` : ""}`, tone: "bad" }); if (event.by > 0) quoteLast(event.by, "flooded"); }
    if (event.type === "bought" && event.from === 0) { lines.push({ text: event.piece ? `${nameOf(game, event.house)} took over your ${pieceName(event.piece)}: they had it half surrounded.${worthOf(event.piece)} You got ${Math.floor(RULES.takeover.coins / 2)} coins. Forests grown wild can't be taken.` : `${nameOf(game, event.house)} bought out your empty claim. You got ${RULES.buyout.coins} coins.`, tone: "bad" }); quoteLast(event.house, "bought"); }
    if (event.type === "pledged" && event.house > 0) lines.push({ text: `${nameOf(game, event.house)} has pledged its legacy: ${lowerFirst(LEGACIES.find(({ id }) => id === event.legacy)?.name ?? "")}.` });
    if (event.type === "bought" && event.house === 0 && event.piece) lines.push({ text: `You took over a ${pieceName(event.piece)} of ${nameOf(game, event.from)}.`, tone: "good" });
    if (event.type === "struck" && (event.target === 0 || event.house === 0)) {
      const { name, strike } = projectOf(event.project);
      const cost = event.points ? `${event.points} points` : `${event.coins ?? strike?.coins ?? 0} coins`;
      const other = nameOf(game, event.house === 0 ? event.target : event.house);
      if (event.target === 0) lines.push(event.turned ? { text: `Your night watch turned ${other}'s ${name.toLowerCase()} back on them. They lose ${cost} today.`, tone: "good" } : { text: `${other} played ${name.toLowerCase()} against you: you lose ${cost} today.`, tone: "bad" });
      else lines.push(event.turned ? { text: `${other} was on watch and turned your ${name.toLowerCase()} back. You lose ${cost} today.`, tone: "bad" } : { text: `Your ${name.toLowerCase()} hit ${other}: they lose ${cost} today.`, tone: "good" });
      if (event.target === 0 && event.turned) quoteLast(event.house, "foiled");
      if (event.target === 0 && !event.turned) quoteLast(event.house, dawnPlace(game, 0, game.yesterday) === 1 ? "leader" : "struck");
    }
    if (event.type === "raided" && event.target === 0) {
      lines.push(event.turned ? { text: `Your night watch stopped ${nameOf(game, event.house)} before they reached your ${event.kind}.`, tone: "good" } : { text: `${nameOf(game, event.house)} ${raidNews(event)} of yours: ${count(event.points, "point")} gone.${event.burnt ? " The ground is still yours to plant." : again}`, tone: "bad" });
      quoteLast(event.house, event.turned ? "foiled" : "burned");
    }
    if (event.type === "raided" && event.house === 0) lines.push(event.turned ? { text: `${nameOf(game, event.target)} was on watch, so your raid came to nothing.`, tone: "bad" } : { text: `You ${raidNews(event)} of ${nameOf(game, event.target)}: they lost ${count(event.points, "point")}.`, tone: "good" });
    if ((event.type === "raided" || event.type === "struck") && event.hired) lines.push(event.turned ? { text: `${nameOf(game, event.house)} went after ${nameOf(game, event.target)} for you, and ran into a watch.`, tone: "bad" } : { text: event.type === "raided" ? `Your coins at work: ${nameOf(game, event.house)} ${raidNews(event)} of ${nameOf(game, event.target)}, who lost ${count(event.points, "point")}.` : `Your coins at work: ${nameOf(game, event.house)} robbed ${nameOf(game, event.target)}.`, tone: "good" });
    if (event.type === "outbid" && event.house === 0) {
      const gone = event.winner < 0;
      lines.push({ text: gone ? `Your secret bid for a ${event.placement} couldn't go ahead: ${event.placement === "city" ? "another House founded a city on or beside that hex first" : "that hex was built on or changed hands first"}. You got your coins and your bid back.` : `${nameOf(game, event.winner)} beat you to a hex with a bid of ${event.bid}, to your ${event.own}${event.bid === event.own ? ". Ties go to whoever has done less for the planet" : ""}. Your coins are back.`, tone: "bad" });
      if (!gone) quoteLast(event.winner, "outbid");
    }
    if (event.type === "placed" && event.house > 0 && event.project !== undefined && isWonder(event.project) && !game.houses[0]?.played.some(({ id }) => isWonder(id))) {
      const left = wondersLeft(game, event.project);
      lines.push({ text: `${nameOf(game, event.house)} raised the ${projectOf(event.project).name}${left > 0 ? ". There is room for one more on this planet" : ", and there is no room left for yours"}.` });
    }
    if (event.type === "stand" && (event.house === 0 || event.target === 0)) {
      const mineToo = event.house === 0;
      lines.push({ text: mineToo ? event.won ? `Your last stand worked: ${RULES.stand.points} points taken from ${nameOf(game, event.target)}.` : `${nameOf(game, event.target)} was on watch. Your last stand cost you ${RULES.stand.risk} points.` : event.won ? `${nameOf(game, event.house)} made a last stand and took ${RULES.stand.points} points from you.` : `Your night watch broke ${nameOf(game, event.house)}'s last stand.`, tone: mineToo === event.won ? "good" : "bad" });
    }
    if (event.type === "melted") lines.push({ text: `Polar ice melted: ${count(event.hexes.length, "new hex", "new hexes")} to build on.` });
  }
  const lapsed = events.filter((event) => event.type === "lapsed" && event.house === 0).length;
  if (lapsed) lines.push({ text: `${count(lapsed, "empty claim")} of yours ran out. Claims last ${RULES.claimNights} nights unless you build.`, tone: "bad" });
  const won = events.filter((e) => (e.type === "placed" || e.type === "bought") && e.house === 0).length - events.filter((e) => e.type === "bought" && e.house === 0).length;
  const taken = events.flatMap((e) => (e.type === "placed" && e.house === 0 ? [e.placement === "building" ? projectOf(e.project ?? "").name.toLowerCase() : e.placement === "buyout" ? "buyout" : e.placement] : []));
  if (won) lines.push({ text: `You won ${count(won, "secret bid")}: ${taken.join(", ")}.`, tone: "good" });
  const victims = new Map<number, number>();
  for (const e of events) if (e.type === "flooded" && e.owner > 0 && e.by === 0) victims.set(e.owner, (victims.get(e.owner) ?? 0) + 1);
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
  places: "Mostly a new place or wonder. Places are pieces standing together in a set shape: see Places in Standings."
};
/** The main reason a House gained points yesterday, in words a new player can copy. */
const whyOf = (game: Game, id: number): string => {
  const [now, before] = [game.dawn[id], game.yesterday[id]];
  if (!now || !before) return "";
  const parts = PARTS.map(({ key, name }) => ({ key, name, by: now[key] - before[key] })).filter(({ by }) => by > 0).sort((a, b) => b.by - a.by);
  const [top, next] = parts;
  const made = placesOf(game, game.houses[id] as House).at(-1)?.name;
  const called = (key: string, name: string): string => (key === "places" && made ? `places and wonders such as ${made}` : name);
  if (top && next && next.by >= 4) return `${parts.slice(0, 3).map(({ key, name, by }) => `${called(key, name)} +${by}`).join(", ")}.`.replace(/^./, (first) => first.toUpperCase());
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

/** The rival who had the best day, and why. Always on the card: a lead that melts without a reason feels like a cheat. */
export const surgeOf = (game: Game): Line | undefined => {
  const mine = gainOf(game, 0).total;
  const [best] = game.houses.slice(1).map((house) => ({ house, gain: gainOf(game, house.id).total })).sort((a, b) => b.gain - a.gain);
  if (!best || game.day < 3 || best.gain < 8 || best.gain <= mine + 2) return undefined;
  return { text: `${best.house.name} made ${best.gain} points yesterday, to your ${Math.max(0, mine)}. ${whyOf(game, best.house.id)}` };
};

/** The same, as the night's last headline, over the rival's own land: a big gain should be seen happening. */
export const surgeNews = (game: Game): readonly { readonly text: string; readonly hex: number | undefined; readonly gain?: string }[] => {
  const best = game.houses.slice(1).map((house) => ({ house, gain: gainOf(game, house.id).total })).sort((a, b) => b.gain - a.gain)[0];
  if (!surgeOf(game) || !best || game.phase === "over") return [];
  const showpiece = placesOf(game, best.house).at(-1)?.hex ?? game.hexes.findIndex((at) => at.owner === best.house.id && at.piece?.grown);
  return [{ text: `${best.house.name} made ${best.gain} points today. ${whyOf(game, best.house.id)}`, hex: showpiece < 0 ? best.house.afc : showpiece, gain: `+${best.gain}` }];
};

/** Where a House's points tonight are likely to come from, biggest first. */
export const sourcesTonight = (game: Game, id: number): string => {
  const parts = foreseen(game)[id]?.parts ?? {};
  return PARTS.map(({ key, name }) => ({ name, by: parts[key] ?? 0 })).filter(({ by }) => by >= 2).sort((a, b) => b.by - a.by).slice(0, 2).map(({ name }) => name).join(", then ");
};

/** The rival likely to have the biggest night, before it happens: a surge should be seen coming, with something to do about it. */
export const watchOut = (game: Game): Line | undefined => {
  const [me, ...rivals] = game.houses;
  if (!me || game.day < 4 || game.lastDay) return undefined;
  const mine = scoreOf(game, me).total;
  const gains = tonight(game);
  const [next] = rivals.filter((house) => scoreOf(game, house).total + (gains[house.id] ?? 0) >= mine).sort((a, b) => (gains[b.id] ?? 0) - (gains[a.id] ?? 0));
  const gain = next ? gains[next.id] ?? 0 : 0;
  if (!next || gain < 18) return undefined;
  return { text: `${next.name} could make ${gain} points or more tonight${sourcesTonight(game, next.id) ? `, mostly from ${sourcesTonight(game, next.id)}` : ""}. ${check({ ...game, phase: "day" }, 0, { type: "sabotage", target: next.id }).ok ? "Strike at them in Standings, or take the ground you both want." : "Take the ground you both want first."}` };
};

/** What the player built that the sea could reach tonight. */
export const wetTonight = (game: Game): readonly number[] => game.kind.gentle ? [] : game.hexes.flatMap((hex, i) => (hex.owner === 0 && hex.piece && hex.piece.kind !== "afc" && poursUntilFlood(game, i) > 0 && poursUntilFlood(game, i) <= RULES.poursPerNight ? [i] : []));

/** What tonight could decide, so an ending or a lost milestone is never a surprise. */
export const aheadOf = (game: Game): Line[] => {
  const lines: Line[] = [];
  const me = game.houses[0];
  const [risk] = atRisk({ ...game, phase: "day" });
  if (risk) lines.push({ text: `${risk.rival.name} could take over your ${pieceName(game.hexes[risk.hex]?.piece)} tonight: they have it half surrounded.`, tone: "bad" });
  if (game.lastDay) {
    lines.push({ text: `The World fair is open in Projects. ${RULES.fairPoints} points for the biggest bid, ${RULES.fairSecond} for the second.${standTarget(game, 0) ? ` You are far enough behind to make a last stand there too, for ${RULES.stand.points} points from the leader.` : ""}${me?.guarded || game.kind.gentle ? "" : " Rivals can still burn a wild forest or black out an arcology: a night watch stops them."}` });
  }
  const great = greatTonight(game);
  if (great) lines.push({ text: `Tonight's great work is the ${projectOf(great).name}. Bid for it in Projects: ${lowerFirst(projectOf(great).text)}` });
  const wet = wetTonight(game).map((i) => `${pieceName(game.hexes[i]?.piece)} in ${game.basins[game.hexes[i]?.basin ?? -1]?.name}`);
  if (wet.length && !game.lastDay) lines.unshift({ text: `Tonight's water could flood your ${wet.join(" and ")}. A levee keeps a hex dry.`, tone: "bad" });
  const ending = game.hexes.filter((hex, i) => hex.owner === 0 && !hex.piece && nightsLeft(game, i) === 1).length;
  if (ending && !game.lastDay) lines.unshift({ text: `${ending === 1 ? "A claim of yours ends" : `${ending} of your claims end`} tonight. Build there, or tap one to hold it longer.`, tone: "bad" });
  for (const milestone of milestonesOf(game)) {
    if (game.milestones[milestone.id]) continue;
    const near = game.houses.filter((house) => house.id > 0 && milestone.target - milestone.progress(game, house) === 1);
    const missing = me ? milestone.target - milestone.progress(game, me) : 9;
    if (missing === 1) lines.unshift({ text: `You are 1 away from a milestone: ${lowerFirst(milestone.text)}.${near.length ? ` So ${near.length === 1 ? `is ${near[0]?.name}` : `are ${near.length} rivals`}.` : ""}`, tone: "good" });
    else if (near.length && missing > 0 && missing <= 3) lines.unshift({ text: `${near.length === 1 ? `${near[0]?.name} is` : `${near.length} Houses are`} 1 away from a milestone: ${lowerFirst(milestone.text)}. You need ${missing}.` });
  }
  const edge = game.lastDay ? [] : leadersEdge(game);
  const bids = lines.filter(({ text }) => text.startsWith("Tonight's great work"));
  const rest = [...edge, ...lines.filter((line) => !bids.includes(line))];
  return [...bids, ...rest.filter(({ tone }) => tone === "bad"), ...rest.filter(({ tone }) => tone !== "bad").slice(0, 2)];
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

/** What each plotter means to do to the player tonight, and what it would cost. */
export const plotTexts = (game: Game): readonly { readonly house: number; readonly text: string; readonly cost: string; /** Where a watch would stop it. */ readonly post?: "land" | "lander" }[] => plotsTonight(game).map((plot) => {
  const { points, coins } = plotCost(game, plot);
  const land = atLand(game, plot);
  const stopped = !openPlots(game).includes(plot);
  const what = !land ? points ? "sabotage you" : "steal your coins" : raidWords(game.hexes[plot.hex ?? -1]?.piece).plan;
  return { house: plot.house, text: `${game.houses[plot.house]?.name} plans to ${what} tonight${plot.grudge ? ", for what you did to them" : ""}.`, cost: `${points ? `Costs you ${count(points, "point")}.` : `Costs you ${count(coins, "coin")} tomorrow.`} ${stopped ? "Your watch is posted for tonight, and will stop it." : `A watch on your ${land ? "land" : "lander"} stops it.`}${land && game.hexes[plot.hex ?? -1]?.piece?.kind === "forest" && !game.hexes[plot.hex ?? -1]?.piece?.grown ? " Grown wild, it would only burn back to a young one." : ""}`, post: land ? "land" : "lander" };
});

/** Ground a rival is after today, near enough for the player to get in the way. */
export const intentText = (game: Game): string | undefined => {
  const intent = intentToday(game);
  if (!intent) return undefined;
  const what = intent.placement === "city" ? "found a city" : intent.placement === "forest" ? "plant a forest" : `build ${withArticle(projectOf(intent.action.type === "play" ? intent.action.project : "").name.toLowerCase())}`;
  return `${game.houses[intent.house]?.name} means to ${what} near you tonight.`;
};

/** Sends a plotter after the best placed rival instead. */
const hireButton = (game: Game, plotter: number, begin: (order: Action) => void): HTMLElement | false => {
  const mark = markFor(game, plotter);
  const action: Action | undefined = mark && { type: "truce", target: plotter, onto: mark.id };
  return action !== undefined && check({ ...game, phase: "day" }, 0, action).ok && h("button", { onclick: () => begin(action) }, `Send them after ${mark?.name.replace("House ", "")}: ${RULES.hireCoins} coins`);
};

export const morningReport = (game: Game, events: readonly GameEvent[], begin: (order?: Action) => void): HTMLElement => {
  const { lines, quote } = linesOf(game, events);
  const table = standings(game);
  const place = dawnPlace(game, 0);
  const rival = table.find((entry) => entry.house.id > 0);
  const gap = (game.dawn[0] ? game.dawn[0].total : 0) - (rival ? rival.score.total : 0);
  const early = game.dawn.map((score) => score.total);
  const spread = Math.max(...early) - Math.min(...early);
  const news = gainOf(game, rival?.house.id ?? 1);
  const speaker = quote ?? sorest(game, events) ?? (gap < 0 && rival ? { house: rival.house.id, kind: "leading" as const } : undefined);
  const trait = game.houses[speaker?.house ?? 0]?.traitId ?? "";
  const counted = game.day >= 4 && !game.lastDay ? leadWithBonuses(game) : undefined;
  // Only worth a sentence when the end bonuses change who is ahead.
  const bonuses = counted && counted.house.id !== (gap >= 0 ? 0 : rival?.house.id) ? counted : undefined;
  const ahead = aheadOf(game);
  const surge = surgeOf(game);
  // A night this good is the news, whatever a rival may do next.
  const big = Math.max(...game.houses.slice(1).map(({ id }) => gainOf(game, id).total)) >= 15;
  const plots = plotTexts(game);
  const plot = plots[0];
  const { shown, rest } = briefly(lines, plot !== undefined);
  const gained = shown[0] && /^You (gained|lost) (\d+) points?: (.*)$/s.exec(shown[0].text);
  const rivalPlan = intentToday(game);
  // One thing to decide a morning is enough: with a rival's plan on the card, the rest waits behind "More from the night".
  // What the player could lose tonight is never tucked away.
  const alarms = ahead.filter(({ tone }) => tone === "bad");
  // A leap by whoever leads is always explained: nobody can answer what they can't read.
  const leap = plot && big && surge ? [surge] : [];
  const rivalNews = [...(leap.length ? [watchOut(game)] : big ? [surge, watchOut(game)] : [watchOut(game), surge]), ...ahead.filter((line) => !alarms.includes(line))].filter((line) => line !== undefined);
  const upFront = plot || rivalPlan ? 0 : 1;
  const [headline, others] = [rivalNews.slice(0, upFront)[0], rivalNews.slice(upFront)];
  const list = (items: readonly Line[]): HTMLElement => h("ul", {}, ...items.map((line) => h("li", { class: line.tone ?? "" }, line.text)));
  return h("section", { class: "sheet", label: "Morning report" },
    h("div", {}, h("h2", {}, game.lastDay ? "The planet is alive. This is the last day." : `Day ${game.day}`), h("small", {}, game.day <= 3 && gap < 0 ? `It is early: everyone is within ${count(spread, "point")}.` : gap > 0 ? `You lead by ${count(gap, "point")}.` : gap === 0 ? `You share the lead with ${rival?.house.name}.` : `You are ${ordinal(place)}, ${count(-gap, "point")} behind ${rival?.house.name}.`, bonuses && ` ${bonuses.by <= 0 ? "With end bonuses it is level." : bonuses.house.id === 0 ? `With end bonuses you lead by ${bonuses.by}.` : `With end bonuses, ${bonuses.house.name} leads you by ${bonuses.by}.`}`)),
    ...prizesOf(events).map(({ name, text, points }) => h("div", { class: "prize" }, h("span", { class: "medal", style: "--medal:#ffd65c" }, `+${points}`), h("p", {}, h("strong", {}, name), h("br", {}), `Milestone ${points === RULES.milestonePoints ? "won" : points === RULES.milestoneTie ? "shared" : "reached"}: ${lowerFirst(text)}`))),
    gained !== null && gained !== undefined && h("div", { class: `sum ${gained[1] === "lost" ? "bad" : "good"}` }, h("strong", {}, `${gained[1] === "lost" ? "−" : "+"}${gained[2]}`), h("small", {}, gained[3])),
    (gained ? shown.length > 1 : true) && list(lines.length ? shown.slice(gained ? 1 : 0) : [{ text: "A quiet night. Nothing of yours changed." }]),
    ...plots.map(({ house, text, cost, post }) => h("div", { class: "who plot" }, portrait(game.houses[house]?.traitId ?? "", "glad"), h("p", {}, h("strong", {}, text), h("br", {}), h("small", {}, cost)), h("div", { class: "pair" },
      post && check({ ...game, phase: "day" }, 0, { type: "guard", what: post }).ok && h("button", { onclick: () => begin({ type: "guard", what: post }) }, `Guard it: ${guardCost(game.houses[0] ?? { watches: 0 }).coins} coins`),
      check({ ...game, phase: "day" }, 0, { type: "truce", target: house }).ok && h("button", { onclick: () => begin({ type: "truce", target: house }) }, `Pay them off: ${RULES.truceCoins} coins`), hireButton(game, house, begin)))),
    plots.length > 1 && h("small", {}, "One watch stands in one place. You can also pay one of them to stay home."),
    !plot && rivalPlan && h("div", { class: "who plan" }, portrait(game.houses[rivalPlan.house]?.traitId ?? "", "calm"), h("p", {}, h("strong", {}, intentText(game)), h("br", {}), h("small", {}, `It's marked on the map. They hold ${game.houses[rivalPlan.house]?.resources.coins} coins: outbid them there, or let it go.`))),
    ...events.flatMap((event) => (event.type !== "gift" ? [] : [h("div", { class: "who plan" }, portrait(game.houses[event.house]?.traitId ?? "", "glad"), h("p", {}, h("small", {}, `${leaderOf(game.houses[event.house]?.traitId ?? "")} came by with ${event.amount} ${event.what}`), h("br", {}), `“${giftWords(game.houses[event.house]?.traitId ?? "")}”`))])),
    !plot && !rivalPlan && !events.some(({ type }) => type === "gift") && speaker && h("div", { class: "who" }, portrait(trait, speaker.kind === "hurt" || speaker.kind === "beaten" ? "cross" : "glad"), h("p", {}, h("small", {}, leaderOf(trait)), h("br", {}), `“${tauntOf(speaker.kind, game.day, trait, speaker.house)}”`)),
    !game.lastDay && likelyEnd(game) <= game.day + 1 && h("p", { class: "tip" }, h("strong", {}, "Tomorrow is probably the last day."), " Forests planted today can still grow wild tomorrow. Forests planted tomorrow can't."),
    game.lastDay && raceBars(game, { few: 4, threats: true }),
    game.lastDay && h("small", {}, "What each rival could still gain is on the right."),
    list([...leap, ...alarms, ...(headline ? [headline] : [])]),
    atRisk({ ...game, phase: "day" }).length > 0 && !plots.some(({ post }) => post === "land") && check({ ...game, phase: "day" }, 0, { type: "guard", what: "land" }).ok && h("button", { onclick: () => begin({ type: "guard", what: "land" }) }, `Guard your land: ${guardCost(game.houses[0] ?? { watches: 0 }).coins} coins`),
    ...wetTonight(game).slice(0, 1).map((hex) => check({ ...game, phase: "day" }, 0, { type: "wall", hex }).ok && h("button", { onclick: () => begin({ type: "wall", hex }) }, `Build a levee for the ${pieceName(game.hexes[hex]?.piece)}: ${RULES.wall.coins} coins`)),
    likelyEnd(game) > game.day + 1 && coachFor(game) !== undefined && ((ahead.length === 0 && upFront > 0) || /▲|running out/.test(coachFor(game) ?? "")) && h("p", { class: "tip" }, coachFor(game)),
    (rest.length > 0 || others.length > 0 || news.total > 0) && unfold("More from the night", h("small", {}, game.day >= 4 ? endText(game) : ""), list([...rest, ...others, ...(rival && news.total > 0 ? [{ text: `${gap >= 0 ? "Closest rival" : "Leader"} ${rival.house.name} gained ${news.total}: ${news.parts}.` }] : [])])),
    h("button", { class: "main", onclick: () => begin() }, game.lastDay ? "Make it count" : "Start the day"));
};
