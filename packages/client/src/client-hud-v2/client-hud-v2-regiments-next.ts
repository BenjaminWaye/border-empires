// The Regiments screen's one next step. The page named three "nearest" enemies that disagreed (a fort at 256 tiles, a
// rival at 16, a town at 22), told the player in a sentence to raise a flag, and hid the way there in a row that looked
// like text (owner 2027-01-01: "takes too long time to understand this page"). Now: one enemy, one button.
import { REGIMENT_SIZE, type RegimentState } from "@border-empires/shared";
import { marchTargetsCached, nearestFartherTarget, unreachableTargetCached, targetRewardText, type MarchTarget } from "../client-march-targets/client-march-targets.js";
import { targetOddsText } from "../client-march-targets/client-target-odds.js";
import { nearestRival, nearestRivalTooFar } from "../client-regiments/client-regiments-rival.js";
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

/** March opens the march card from there; with every flag in use it can only show the target. */
const marchButton = (state: RegimentsScreenState, all: Overview, from: Point, target: Point, wide = ""): string => {
  const standing = all.flags.some((flag) => flag.x === from.x && flag.y === from.y);
  return standing || all.flags.length < (state.musterFlagLimit ?? Number.POSITIVE_INFINITY)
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

const rivalBox = (state: RegimentsScreenState): string => {
  const rival = nearestRival(state);
  if (!rival) return "";
  const where = capital(rival.direction);
  if (rival.overWater) return box(rival.name, "", `${where} · across water`, "");
  return box(rival.name, tilesText(rival.tiles), `${where} · ${nearestRivalTooFar() ? "too far to march" : "not in sight yet"}`, rival.from ? showButton(rival.from, "Go to border ›") : "");
};

const firstRegiment = (state: RegimentsScreenState, all: Overview): string => {
  const home = all.homes.find((entry) => entry.active && entry.kind !== "fort" && entry.held < entry.capacity) ?? all.homes.find((entry) => entry.active && entry.held < entry.capacity);
  if (!home) return box("Needs a Town", "", "Grow a Settlement to train regiments", "");
  const short = state.manpower < REGIMENT_SIZE;
  const rival = nearestRival(state);
  return box("Train your first regiment", "", `1 min · 1 coin a day${rival && !rival.overWater ? ` · ${rival.name}, ${tilesText(rival.tiles)} ${rival.direction}` : ""}`,
    `<button type="button" class="v2r-btn v2r-btn-gold v2r-btn-wide" data-v2-regiments-train="${home.x},${home.y}"${short ? " disabled" : ""}>${short ? `Needs ${REGIMENT_SIZE} MP` : `Train · ${REGIMENT_SIZE} MP`}</button>`);
};

/** The box, and the other targets for the foot of the page. Nothing to decide while the army is out on its orders. */
export const nextStep = (state: RegimentsScreenState, all: Overview, nowMs: number): { next: string; also: string } => {
  if (all.total === 0) return { next: firstRegiment(state, all), also: "" };
  const { idle, home } = marchFrom(all);
  const from = idle ?? home;
  const view = state.playerNames ? { ...state, playerNames: state.playerNames } : undefined;
  const targets = from && view ? marchTargetsCached(view, from, nowMs) : [];
  const busy = !idle && all.onFlags + all.marching.length > 0;
  const first = busy ? undefined : targets[0];
  const rows = (from ? targets.filter((target) => target !== first) : [])
    .map((t) => `<li class="v2r-item"><button type="button" class="v2r-place" data-v2-regiments-show="${t.x},${t.y}"><span class="v2r-name">${esc(t.label)}</span><span class="v2r-amt">${tilesText(t.tiles)}</span></button><div class="v2r-send"><span class="v2r-to">${esc(factsOf(state, from!, t, nowMs))}</span>${marchButton(state, all, from!, t)}</div></li>`);
  const rival = nearestRival(state);
  const rivalListed = targets.some((t) => state.tiles.get(`${t.x},${t.y}`)?.ownerId === rival?.playerId);
  if (targets.length > 0 && rival?.from && !rivalListed) rows.push(`<li class="v2r-item"><button type="button" class="v2r-place" data-v2-regiments-show="${rival.from.x},${rival.from.y}"><span class="v2r-name">${esc(rival.name)} <small>${rival.direction}</small></span><span class="v2r-amt">${tilesText(rival.tiles)}</span></button></li>`);
  const also = rows.join("");
  if (busy) return { next: "", also };
  if (first && from) return { next: box(first.label, tilesText(first.tiles), factsOf(state, from, first, nowMs), marchButton(state, all, from, first, " v2r-btn-wide")), also };
  const blocked = from && view ? unreachableTargetCached(view, from, nowMs) : undefined;
  if (blocked) return { next: box(blocked.label, tilesText(blocked.tiles), "No land route", showButton(blocked, "Show ›")), also };
  const unseen = rivalBox(state);
  if (unseen) return { next: unseen, also };
  const farther = from && view ? nearestFartherTarget(view, from, nowMs) : undefined;
  if (farther) return { next: box(farther.label, tilesText(farther.tiles), "Too far to march", showButton(farther, "Show ›")), also };
  const afc = all.homes.find((entry) => entry.kind === "afc");
  return { next: box("No enemy seen", "", "Scout drones find them", afc ? showButton(afc, "Go to AFC ›") : ""), also };
};
