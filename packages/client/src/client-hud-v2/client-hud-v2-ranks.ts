import { readableVictoryLabel } from "../client-victory-labels/client-victory-labels.js";
// Ranks for the new HUD, drawn as the race for the Duke's seat: one track per
// victory path from zero to the win line, with the top three's crests and yours
// placed by their numeric progress. Standings below keep the plain ranking.

import type { LeaderboardOverallEntry, SeasonVictoryObjectiveView, SeasonWinnerView } from "../client-types.js";
import { assignLanes, LANE_STEP_PX } from "./client-hud-v2-ranks-lanes.js";
import { crestLettersFor } from "./client-hud-v2-crest-letters.js";
import { seasonWinnerName, seasonWinnerPath } from "./client-hud-v2-season-winner.js";
import type { CrestCosmeticId, LiveLongestRoad } from "@border-empires/shared";
import { emblemFaceHtml } from "../client-house-crest/client-house-crest.js";
import type { FealtyStanding } from "../client-fealty/client-fealty.js";
import { longestRoadCardHtml } from "../client-achievements/client-achievements-html.js";

export type RanksInput = {
  me: string;
  objectives: readonly SeasonVictoryObjectiveView[];
  /** Set once the season is crowned; the banner and winning track then say "won" instead of "holding". */
  winner?: SeasonWinnerView | undefined;
  overall: readonly LeaderboardOverallEntry[];
  selfOverall: LeaderboardOverallEntry | undefined;
  nameOf: (playerId: string) => string;
  colorOf: (playerId: string) => string | undefined;
  /** A House's crest (cosmetic); its letters show when unset. */
  crestOf?: (playerId: string) => CrestCosmeticId | undefined;
  /** Your side of the oath with a House you are bound to; undefined without one. */
  oathWith?: (playerId: string) => FealtyStanding | undefined;
  /** Live Longest Road holder (LONGEST_ROAD push); undefined hides the card. */
  longestRoad?: LiveLongestRoad | null | undefined;
};

// A whole world of Houses fits (SIMULATION_MAX_SEASON_PLAYERS): ranks 11-22 hid the ones a fighter was looking for (fast playtest run 13, pt-predator).
export const STANDINGS_CAP = 120;

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Leader's share of the way to the win line; 1 once they meet it. */
export const leaderShare = (o: SeasonVictoryObjectiveView): number | undefined =>
  o.conditionMet ? 1 : typeof o.progress === "number" ? clamp01(o.progress) : undefined;

/** Your own share; the leader's value when you lead the path. */
export const selfShare = (o: SeasonVictoryObjectiveView, me: string): number | undefined => {
  if (o.leaderPlayerId === me) return leaderShare(o);
  return typeof o.selfProgress === "number" ? nonLeaderShare(o, o.selfProgress) : undefined;
};

/** A non-leader's track position from their progress (the viewer's selfProgress or a contender's). Every path,
 *  Economic Ascendancy included, reports it on the leader's scale: the fraction of the way to the win line. */
export const nonLeaderShare = (_o: SeasonVictoryObjectiveView, progress: number): number | undefined => clamp01(progress);

export const formatHold = (seconds: number | undefined): string => {
  if (seconds === undefined) return "";
  const totalMinutes = Math.ceil(seconds / 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h${m > 0 && h < 10 ? ` ${m}m` : ""}` : `${Math.max(1, m)}m`;
};

/** The path you're closest on (ignoring ones you can't be placed on). */
export const closestPath = (objectives: readonly SeasonVictoryObjectiveView[], me: string): SeasonVictoryObjectiveView | undefined =>
  [...objectives]
    .filter((o) => selfShare(o, me) !== undefined)
    .sort((a, b) => (selfShare(b, me) ?? 0) - (selfShare(a, me) ?? 0))[0];

type CrestLetters = (name: string) => string;

const crest = (name: string, color: string | undefined, extra: string, letters: CrestLetters, charge?: CrestCosmeticId): string => {
  const text = letters(name);
  const two = !charge && text.length > 1 ? " v2r-crest-2" : "";
  return `<span class="v2r-crest house-emblem ${extra}${two}">${emblemFaceHtml(text, charge, color ?? "#5a4828")}</span>`;
};

/** Every empire name a Ranks view can show, so shared crest letters get a second letter. */
const ranksNames = (input: RanksInput): string[] => [
  input.nameOf(input.me) || "You",
  ...input.overall.map((e) => e.name),
  ...input.objectives.flatMap((o) => [
    o.leaderPlayerId ? input.nameOf(o.leaderPlayerId) || o.leaderName : o.leaderName,
    ...(o.contenders ?? []).map((c) => input.nameOf(c.playerId) || c.name)
  ])
].filter((name): name is string => typeof name === "string" && name.trim() !== "");

type TrackPin = { playerId: string; share: number; priority: number; title: string; color: string | undefined; classes: string; crest: string };

const pinsHtml = (pins: readonly TrackPin[]): { html: string; lanes: number } => {
  const lanes = assignLanes(pins);
  const deepest = Math.max(0, ...lanes.map(Math.abs));
  const html = pins.map((pin, i) => {
    const lane = lanes[i] ?? 0;
    const left = `left:${(pin.share * 100).toFixed(1)}%`;
    // The crest on the rail (the frontmost of a cluster) draws over laned ones.
    const z = `z-index:${10 - Math.abs(lane)}`;
    const shift = lane === 0 ? "" : `;--v2r-lane:${lane * LANE_STEP_PX}px`;
    const tick = lane === 0 ? "" : `<span class="v2r-tick" style="${left};background:${esc(pin.color ?? "#5a4828")}" aria-hidden="true"></span>`;
    // Each crest opens that player's profile, like the Standings rows.
    return `${tick}<button type="button" class="${pin.classes}" style="${left};${z}${shift}" title="${pin.title}" data-hud-v2-profile="${esc(pin.playerId)}">${pin.crest}</button>`;
  }).join("");
  return { html, lanes: deepest };
};

const trackHtml = (o: SeasonVictoryObjectiveView, input: RanksInput, letters: CrestLetters): string => {
  const lead = leaderShare(o);
  const mine = selfShare(o, input.me);
  const iLead = o.leaderPlayerId === input.me;
  const leaderName = o.leaderPlayerId ? input.nameOf(o.leaderPlayerId) || o.leaderName : o.leaderName;
  const holding = o.conditionMet && o.leaderName;
  const pins: TrackPin[] = [];
  if (lead !== undefined && o.leaderPlayerId && !iLead) {
    const color = input.colorOf(o.leaderPlayerId);
    pins.push({ playerId: o.leaderPlayerId, share: lead, priority: 3, color, classes: "v2r-pin", title: `${esc(leaderName)} · ${esc(readableVictoryLabel(o.progressLabel))}`, crest: crest(leaderName, color, holding ? "v2r-holding" : "", letters, input.crestOf?.(o.leaderPlayerId)) });
  }
  // Runners-up (2nd and 3rd); the viewer is drawn by their own pin instead.
  for (const c of (o.contenders ?? []).filter((entry) => entry.playerId !== input.me)) {
    const share = nonLeaderShare(o, c.progress);
    if (share === undefined) continue;
    const name = input.nameOf(c.playerId) || c.name;
    const color = input.colorOf(c.playerId);
    pins.push({ playerId: c.playerId, share, priority: 1, color, classes: "v2r-pin v2r-pin-rival", title: esc(name), crest: crest(name, color, "v2r-rival", letters, input.crestOf?.(c.playerId)) });
  }
  if (mine !== undefined) {
    const color = input.colorOf(input.me);
    pins.push({ playerId: input.me, share: mine, priority: 2, color, classes: "v2r-pin v2r-pin-you", title: `You · ${esc(readableVictoryLabel(iLead ? o.progressLabel : o.selfProgressLabel))}`, crest: crest(input.nameOf(input.me) || "You", color, `v2r-you${iLead && holding ? " v2r-holding" : ""}`, letters, input.crestOf?.(input.me)) });
  }
  const laid = pinsHtml(pins);
  const leaderLink = o.leaderPlayerId
    ? `<button type="button" class="v2r-name-link" data-hud-v2-profile="${esc(o.leaderPlayerId)}">${esc(leaderName)}</button>`
    : esc(leaderName);
  const won = input.winner?.objectiveId === o.id ? input.winner : undefined;
  const status = won
    ? `<span class="v2r-status v2r-status-won">♛ ${esc(seasonWinnerName(won, input.me, input.nameOf))} won</span>`
    : holding
    ? `<span class="v2r-status v2r-status-hold">⧗ ${iLead ? "You" : leaderLink} holding${o.holdRemainingSeconds === undefined ? "" : ` · ${formatHold(o.holdRemainingSeconds)} left`}</span>`
    : iLead
      ? `<span class="v2r-status v2r-status-you">★ You lead</span>`
      : o.leaderName
        ? `<span class="v2r-status">${leaderLink} leads</span>`
        : `<span class="v2r-status">No contender</span>`;
  // The leader's figure sits under their name; yours gets its own line when you trail.
  const leaderLine = o.leaderName ? `<span class="v2r-path-line">${esc(readableVictoryLabel(o.progressLabel))}</span>` : "";
  // Your vassal leading the race is your doing, and your liege leading it is where your land counts (fast playtest run 10, pt-warlord).
  const oath = !iLead && o.leaderPlayerId ? input.oathWith?.(o.leaderPlayerId) : undefined;
  const oathLine = oath ? `<span class="v2r-path-line v2r-side-oath">${oath === "DEMAND" ? "Sworn to you" : "Your liege"}</span>` : "";
  const youLine = !iLead && o.selfProgressLabel ? `<span class="v2r-path-line v2r-side-you">You · ${esc(readableVictoryLabel(o.selfProgressLabel))}</span>` : "";
  const trackStyle = laid.lanes > 0 ? ` style="height:${44 + laid.lanes * 2 * LANE_STEP_PX}px"` : "";
  return `<div class="v2r-row">
    <div class="v2r-path"><span class="v2r-path-name">${esc(o.name)}</span><span class="v2r-path-line">${esc(readableVictoryLabel(o.thresholdLabel))}</span></div>
    <div class="v2r-track"${trackStyle} role="group" aria-label="${esc(o.name)}: ${esc(readableVictoryLabel(o.progressLabel))}"><span class="v2r-rail"></span><span class="v2r-line" aria-hidden="true"></span>${laid.html}</div>
    <div class="v2r-side">${status}${oathLine}${leaderLine}${youLine}</div>
  </div>`;
};

export const ranksBannerHtml = (input: RanksInput): string => {
  if (input.winner) return `<span class="v2r-banner v2r-banner-won">♛ ${esc(seasonWinnerName(input.winner, input.me, input.nameOf))} won ${esc(seasonWinnerPath(input.winner))}</span>`;
  const holding = input.objectives.filter((o) => o.conditionMet && o.leaderName).sort((a, b) => (a.holdRemainingSeconds ?? Infinity) - (b.holdRemainingSeconds ?? Infinity))[0];
  if (!holding) return `<span class="v2r-banner">Hold any path past the line for 24h</span>`;
  const who = holding.leaderPlayerId === input.me ? "You are" : `${esc(holding.leaderPlayerId ? input.nameOf(holding.leaderPlayerId) || holding.leaderName : holding.leaderName)} is`;
  return `<span class="v2r-banner v2r-banner-hold">⧗ ${who} holding ${esc(holding.name)}${holding.holdRemainingSeconds === undefined ? "" : ` · ${formatHold(holding.holdRemainingSeconds)} to win`}</span>`;
};

/**
 * Your own entry when it is outside the top rows: the server's selfOverall, else your row in the full list
 * (first-15 playtest r1, pt-warlord: dropping out of the top 10 dropped you from Ranks).
 */
export const ownStandingBelowTop = (input: Pick<RanksInput, "me" | "overall" | "selfOverall">): LeaderboardOverallEntry | undefined => {
  if (!input.me || input.overall.slice(0, STANDINGS_CAP).some((e) => e.id === input.me)) return undefined;
  return input.selfOverall?.id === input.me ? input.selfOverall : input.overall.find((e) => e.id === input.me);
};

/**
 * Your row with the House right above and the one right below it (fast playtest run 3, pt-predator and pt-warlord:
 * "I still can't see who is just above or below me").
 */
const aroundOwn = (overall: readonly LeaderboardOverallEntry[], own: LeaderboardOverallEntry): LeaderboardOverallEntry[] => {
  const at = overall.findIndex((e) => e.id === own.id);
  if (at < 0) return [own];
  const above = at - 1 >= STANDINGS_CAP ? overall[at - 1] : undefined;
  const under = overall[at + 1];
  return [...(above ? [above] : []), own, ...(under ? [under] : [])];
};

const standingsHtml = (input: RanksInput, letters: CrestLetters): string => {
  const top = input.overall.slice(0, STANDINGS_CAP);
  const own = ownStandingBelowTop(input);
  const below = own ? aroundOwn(input.overall, own) : [];
  const rows = [...top, ...below];
  const best = Math.max(1, ...rows.map((e) => e.score));
  return rows.map((e) => `${e === below[0] && top.length > 0 && e.rank > top[top.length - 1]!.rank + 1 ? `<span class="v2r-stand-gap" aria-hidden="true">⋯</span>` : ""}<button type="button" class="v2r-stand${e.id === input.me ? " v2r-stand-you" : ""}" data-hud-v2-profile="${esc(e.id)}">
      <span class="v2r-rank">${e.rank}</span>${crest(e.name, input.colorOf(e.id), "", letters, input.crestOf?.(e.id))}<span class="v2r-stand-name">${e.id === input.me ? "You" : esc(e.name)}</span>
      <span class="v2r-stand-bar"><span style="width:${((e.score / best) * 100).toFixed(1)}%"></span></span><span class="v2r-stand-val">${e.score.toLocaleString("en-US", { maximumFractionDigits: 0 })}</span>
    </button>`).join("");
};

export const ranksBodyHtml = (input: RanksInput): string => {
  const letters = crestLettersFor(ranksNames(input));
  const tracks = input.objectives.length > 0
    ? input.objectives.map((o) => trackHtml(o, input, letters)).join("")
    : `<div class="v2s-empty">No Sector Contest running</div>`;
  const best = closestPath(input.objectives, input.me);
  const closest = best
    ? `<section class="v2r-card"><h2 class="v2s-h2">Your closest path</h2><span class="v2r-closest-name">${esc(best.name)}</span><span class="v2r-closest-pct">${Math.round((selfShare(best, input.me) ?? 0) * 100)}%</span><span class="v2r-path-line">${esc(readableVictoryLabel(best.leaderPlayerId === input.me ? best.progressLabel : best.selfProgressLabel))}</span></section>`
    : "";
  return `<div class="v2r-layout">
    <section class="v2r-race"><div class="v2r-axis"><span>Start</span><span>Win line</span></div>${tracks}</section>
    <aside class="v2r-aside">${closest}${longestRoadCardHtml(input.longestRoad, input.me, input.nameOf)}<section class="v2r-card"><h2 class="v2s-h2">Standings <span class="v2s-meta">power score</span></h2>${standingsHtml(input, letters)}</section></aside>
  </div>`;
};
