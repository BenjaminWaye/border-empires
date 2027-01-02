// The Regiments screen's one next step. The page named three "nearest" enemies that disagreed (a fort at 256 tiles, a
// rival at 16, a town at 22), told the player in a sentence to raise a flag, and hid the way there in a row that looked
// like text (owner 2027-01-01: "takes too long time to understand this page"). Now: one enemy, one button.
import { MUSTER_MARCH_MAX_DISTANCE_TILES, REGIMENT_SIZE, type RegimentState } from "@border-empires/shared";
import { marchTargetsCached, nearestFartherTarget, unreachableTargetCached, targetRewardText, type MarchTarget } from "../client-march-targets/client-march-targets.js";
import { UNEXPLORED_ON_THE_WAY, marchArrivalText } from "../client-march-arrival/client-march-arrival.js";
import { targetOddsText } from "../client-march-targets/client-target-odds.js";
import { marchRival, nearestRival, nearestRivalTooFar, rivalStage } from "../client-regiments/client-regiments-rival.js";
import { trucedNeighbour } from "../client-regiments/client-regiments-truced-neighbour.js";
import { esc, type Home, type OwnFlag, type Overview, type RegimentsScreenState } from "./client-hud-v2-regiments-overview.js";

type Point = { x: number; y: number };

/** Waiting at home and free to go. */
export const isReady = (regiment: RegimentState): boolean => regiment.status === "STATIONED" && regiment.size >= 1 && regiment.forFlagX === undefined;

/** Forts keep their guards: no march calls them (sim regiment-flag-supply.ts). */
export const readyToMarch = (all: Overview): RegimentState[] => all.homes.filter((home) => home.kind !== "fort").flatMap((home) => home.here.filter(isReady));

/**
 * Where the next march would start: an idle flag's regiments, else the home with the most ready, where a march raises
 * its own flag.
 */
export const marchFrom = (all: Overview): { idle: OwnFlag | undefined; home: Home | undefined } => {
  const idle = all.flags.filter((flag) => flag.idle && flag.regiments.length > 0).sort((a, b) => b.regiments.length - a.regiments.length)[0];
  const home = all.homes.map((entry) => ({ entry, ready: entry.kind === "fort" ? 0 : entry.here.filter(isReady).length })).filter(({ ready }) => ready > 0).sort((a, b) => b.ready - a.ready)[0]?.entry;
  return { idle, home };
};

const showButton = (at: Point, text: string): string => `<button type="button" class="v2r-btn v2r-btn-gold v2r-btn-wide" data-v2-regiments-show="${at.x},${at.y}">${text}</button>`;

/** A flag stands there already, or one more may be raised. */
const hasFlagFor = (state: RegimentsScreenState, all: Overview, at: Point): boolean =>
  all.flags.some((flag) => flag.x === at.x && flag.y === at.y) || all.flags.length < (state.musterFlagLimit ?? Number.POSITIVE_INFINITY);

/** March opens the march card from there; with every flag in use it can only show the target. */
const marchButton = (state: RegimentsScreenState, all: Overview, from: Point, target: Point, wide = ""): string => {
  return hasFlagFor(state, all, from)
    ? `<button type="button" class="v2r-btn v2r-btn-gold${wide}" data-v2-regiments-march="${from.x},${from.y}" data-target-key="${target.x},${target.y}">March</button>`
    : `<button type="button" class="v2r-btn${wide}" data-v2-regiments-show="${target.x},${target.y}">Show ›</button>`;
};

const box = (title: string, tiles: string, line: string, button: string): string =>
  `<div class="v2r-next"><div class="v2r-next-head"><strong>${esc(title)}</strong>${tiles ? `<span class="v2r-amt">${tiles}</span>` : ""}</div>${line ? `<span class="v2r-to">${esc(line)}</span>` : ""}${button}</div>`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const tilesText = (tiles: number): string => `${tiles} tile${tiles === 1 ? "" : "s"}`;
const factsOf = (state: RegimentsScreenState, from: Point, target: MarchTarget, nowMs: number): string => {
  const odds = targetOddsText(state, from, target, nowMs);
  return [odds ? `Win ${odds}` : "", targetRewardText(state, target), target.arrival].filter(Boolean).join(" · ");
};

/** Where an army would set off for a stage of the way to the rival: the page's own start when in range, else the border. */
const stageFrom = (state: RegimentsScreenState, from: Point | undefined, border: Point | undefined): { start: Point; stage: NonNullable<ReturnType<typeof rivalStage>> } | undefined => {
  for (const start of from ? [from, border] : []) {
    const stage = start && rivalStage(state, start);
    if (start && stage) return { start, stage };
  }
  return undefined;
};

/** The rival as a line at the foot of the page, leading to the border it is measured from. */
const rivalRow = (rival: NonNullable<ReturnType<typeof nearestRival>>, march = ""): string => {
  const words = `<span class="v2r-name">${esc(rival.name)} <small>${rival.direction}${rival.overWater ? " · across water, take a dock to cross" : rival.crossing ? " · by dock" : ""}</small></span>${rival.overWater ? "" : `<span class="v2r-amt">${tilesText(rival.tiles)}</span>`}`;
  return `<li class="v2r-item">${rival.from ? `<button type="button" class="v2r-place" data-v2-regiments-show="${rival.from.x},${rival.from.y}">${words}</button>` : `<div class="v2r-place">${words}</div>`}${march}</li>`;
};

/** March on the row too: with a nearer target above, the rival an army had come for had only a way to the map (round 22, pt-predator). */
const rivalMarch = (state: RegimentsScreenState, all: Overview, from: Point | undefined, rival: NonNullable<ReturnType<typeof nearestRival>>): string => {
  const way = stageFrom(state, from, rival.from);
  return way && hasFlagFor(state, all, way.start) ? `<div class="v2r-send"><span class="v2r-to">Stops at their border</span>${marchButton(state, all, way.start, way.stage)}</div>` : "";
};

/**
 * The button alone said "March 15 tiles that way"; only the card after it told of five hours and 200 manpower, and the
 * one regiment stayed home (round 19, pt-techtree). The stage ends on nobody's land: "does marching start a war?" kept
 * another from it (round 20, pt-grandparent).
 */
const rivalBox = (state: RegimentsScreenState, all: Overview, from: Point | undefined, nowMs: number): string => {
  const rival = nearestRival(state);
  if (!rival) return "";
  const where = capital(rival.direction);
  if (rival.overWater) return box(rival.name, "", `${where} · across water, take a dock to cross`, "");
  const lies = rival.crossing ? `${where} · by dock` : `${where} of your border`;
  const way = stageFrom(state, from, rival.from);
  if (way && hasFlagFor(state, all, way.start)) {
    const { start, stage } = way;
    const arrival = marchArrivalText(state, start, stage, nowMs).replace(`, ${UNEXPLORED_ON_THE_WAY}`, "");
    return box(rival.name, tilesText(rival.tiles), `${lies} · ${rival.tiles > RIVAL_NEAR_TILES ? "explores the way, stops" : "stops"} at their border${arrival ? ` · ${arrival}` : ""}`, `<button type="button" class="v2r-btn v2r-btn-gold v2r-btn-wide" data-v2-regiments-march="${start.x},${start.y}" data-target-key="${stage.x},${stage.y}">${stage.whole - stage.tiles > 3 ? `March the first ${tilesText(stage.tiles)}` : `March ${tilesText(stage.tiles)} that way`}</button>`);
  }
  // The far shore is out of a march's range from here: taking it brings the army within reach.
  if (rival.crossing) return box(rival.name, tilesText(rival.tiles), `${lies} · take the far shore first`, showButton(rival.crossing, "Show the far shore ›"));
  return box(rival.name, tilesText(rival.tiles), `${lies} · ${nearestRivalTooFar() ? "too far to march" : "not in sight yet"}`, rival.from ? showButton(rival.from, "Go to border ›") : "");
};

const trainButton = (state: RegimentsScreenState, home: Point): string => {
  const short = state.manpower < REGIMENT_SIZE;
  return `<button type="button" class="v2r-btn v2r-btn-gold v2r-btn-wide" data-v2-regiments-train="${home.x},${home.y}"${short ? " disabled" : ""}>${short ? `Needs ${REGIMENT_SIZE} MP` : `Train · ${REGIMENT_SIZE} MP`}</button>`;
};

const townHomes = (all: Overview): Home[] => all.homes.filter((home) => home.kind === "town" && home.active);
const openTown = (all: Overview): Home | undefined => townHomes(all).find((home) => home.held === 0);

/** Two marches: pt-warlord set off for a rival 36 tiles away, pt-grandparent was sent at one 79 tiles away with no town guarded (round 18). */
const RIVAL_NEAR_TILES = 2 * MUSTER_MARCH_MAX_DISTANCE_TILES;

/**
 * With nobody to march on, the army's job is its towns: a regiment at home defends the land around it. A player at peace
 * was offered an Insurgent isle no march reaches, and never learned what two regiments were for (six-player playtest
 * round 18, pt-grandparent: army 4).
 */
const guardBox = (state: RegimentsScreenState, all: Overview, nowMs: number): string => {
  const towns = townHomes(all);
  const open = openTown(all);
  if (open) return box(open.label, "", "No guard yet · a regiment here defends the land around it", trainButton(state, open));
  const neighbour = trucedNeighbour(state, nowMs);
  if (neighbour) return box(neighbour.name, "", neighbour.line, showButton(neighbour, "Show ›"));
  return towns.length > 0 ? box(towns.length === 1 ? `${towns[0]!.label} is guarded` : `All ${towns.length} towns guarded`, "", "No enemy in reach", "") : "";
};

const firstRegiment = (state: RegimentsScreenState, all: Overview): string => {
  const home = all.homes.find((entry) => entry.active && entry.kind !== "fort" && entry.held < entry.capacity) ?? all.homes.find((entry) => entry.active && entry.held < entry.capacity);
  if (!home) return box("Needs a Town", "", "Grow a Settlement to train regiments", "");
  const rival = nearestRival(state);
  return box("Train your first regiment", "", `1 min · 1 coin a day${rival && !rival.overWater ? ` · ${rival.name}, ${tilesText(rival.tiles)} ${rival.direction}` : ""}`,
    trainButton(state, home));
};

/** True when an army of yours is already marching on it. */
const marchedOn = (state: RegimentsScreenState, all: Overview, target: Point): boolean =>
  all.flags.some((flag) => {
    const muster = state.tiles.get(`${flag.x},${flag.y}`)?.muster;
    return muster?.mode === "MARCH" && muster.targetX === target.x && muster.targetY === target.y;
  });

/**
 * The box, and the other targets for the foot of the page. Nothing to decide while the whole army is out on its orders;
 * the ones ready at home still have a next step, and not the target the others march on: with two regiments out and more
 * at home, the next dock to take was the last row of the page (round 19, pt-warlord).
 */
export const nextStep = (state: RegimentsScreenState, all: Overview, nowMs: number): { next: string; also: string } => {
  if (all.total === 0) return { next: firstRegiment(state, all), also: "" };
  const { idle, home } = marchFrom(all);
  const from = idle ?? home;
  const view = state.playerNames ? { ...state, playerNames: state.playerNames } : undefined;
  const targets = from && view ? marchTargetsCached(view, from, nowMs).filter((target) => !marchedOn(state, all, target)) : [];
  const busy = !from && all.onFlags + all.marching.length > 0;
  const rival = nearestRival(state);
  const ofRival = (t: Point): boolean => rival !== undefined && state.tiles.get(`${t.x},${t.y}`)?.ownerId === rival.playerId;
  // "March on them" on a House's page opened this one, which offered an unclaimed town instead (round 21, pt-techtree).
  const asked = rival !== undefined && rival.playerId === marchRival();
  // An army out on a flag near a rival came for them: it was offered an unclaimed town four times as far (round 22, pt-predator).
  const nearer = idle !== undefined && rival !== undefined && !targets.some((t) => state.tiles.get(`${t.x},${t.y}`)?.ownerId) && rival.tiles < (targets[0]?.tiles ?? 0) && stageFrom(state, idle, rival.from) !== undefined;
  const first = busy || nearer ? undefined : asked ? targets.find(ofRival) : targets[0];
  const rows = (from ? targets.filter((target) => target !== first) : [])
    .map((t) => `<li class="v2r-item"><button type="button" class="v2r-place" data-v2-regiments-show="${t.x},${t.y}"><span class="v2r-name">${esc(t.label)}</span><span class="v2r-amt">${tilesText(t.tiles)}</span></button><div class="v2r-send"><span class="v2r-to">${esc(factsOf(state, from!, t, nowMs))}</span>${marchButton(state, all, from!, t)}</div></li>`);
  if (targets.length > 0 && rival?.from && !asked && !nearer && !targets.some(ofRival)) rows.push(rivalRow(rival, rivalMarch(state, all, from, rival)));
  const also = rows.join("");
  // The rest of the army stands at the end of that way already: the page offered them a 30-tile march to the land they
  // stood on (round 21, pt-predator).
  const reached = !first && !idle && all.onFlags > 0 && rival?.toward !== undefined && state.tiles.get(`${rival.toward.x},${rival.toward.y}`)?.ownerId === state.me;
  if (busy || reached) return { next: "", also };
  if (first && from) return { next: box(first.label, tilesText(first.tiles), factsOf(state, from, first, nowMs), marchButton(state, all, from, first, " v2r-btn-wide")), also };
  const rivalStep = rivalBox(state, all, from, nowMs);
  // A rival farther than two marches is no evening's war: an open town comes first, then the long way there. One no march
  // reaches is no next step: "129 tiles, too far to march" (round 22, pt-oldphone).
  const overLand = rival !== undefined && !rival.overWater;
  if (overLand && (asked || nearer || rival.tiles <= RIVAL_NEAR_TILES || (!openTown(all) && stageFrom(state, from, rival.from) !== undefined))) return { next: rivalStep, also };
  const guard = guardBox(state, all, nowMs);
  if (guard) return { next: guard, also: also || (rival ? rivalRow(rival) : "") };
  const blocked = from && view ? unreachableTargetCached(view, from, nowMs) : undefined;
  if (blocked) return { next: box(blocked.label, tilesText(blocked.tiles), "No land route", showButton(blocked, "Show ›")), also };
  if (rivalStep) return { next: rivalStep, also };
  const farther = from && view ? nearestFartherTarget(view, from, nowMs) : undefined;
  if (farther) return { next: box(farther.label, tilesText(farther.tiles), "Too far to march", showButton(farther, "Show ›")), also };
  const afc = all.homes.find((entry) => entry.kind === "afc");
  return { next: box("No enemy seen", "", "Scout drones find them", afc ? showButton(afc, "Go to AFC ›") : ""), also };
};
