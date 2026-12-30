// Chronicle for the new HUD: a drawer over the live map built from the
// personal activity timeline. Every event that happened somewhere has a Show
// button that flies the camera there; rivals filter one timeline.

import type { CrestCosmeticId } from "@border-empires/shared";
import { emblemFaceHtml, emblemInitial } from "../client-house-crest/client-house-crest.js";
import { SCREEN_HINTS } from "./client-hud-v2-hints.js";
import type { PersonalActivityCard, PersonalActivityTimeline } from "@border-empires/game-domain";
import { activityCardCoordinates, activityCardCoordinatesLabel, activityCardText } from "../client-activity-dashboard/client-activity-dashboard-format.js";
import { activityCardTone, ACTIVITY_TONE_GLYPH } from "../client-activity-dashboard/client-activity-dashboard-tone.js";
import { clockLabel, localDayKey, shortDayTag } from "../client-activity-dashboard/client-activity-dashboard-time.js";
import { chronicleHeadlineHtml, timelineSpanText, type ChronicleRespawn } from "./client-hud-v2-chronicle-headline.js";
import type { OpenMarch } from "./client-hud-v2-chronicle-open-marches.js";
import { awayNewsSince, awayNewsUntil, type WelcomeBackSummary } from "../client-welcome-back/client-welcome-back.js";
import { chronicleSurveysHtml } from "./client-hud-v2-chronicle-surveys.js";
import { scoutReportFindsHtml } from "./client-hud-v2-chronicle-scout-chips.js";
import { chronicleProgressHtml, chronicleRankHtml, type ProgressDelta, type RankMove } from "./client-hud-v2-chronicle-progress.js";
import { awayDiplomacyHtml } from "./client-hud-v2-chronicle-away-diplomacy.js";
import type { ChronicleSurvey } from "../client-occupation-survey.js";
import type { TruceRequest } from "../client-types.js";

export type ChronicleInput = {
  me: string;
  timeline: PersonalActivityTimeline | undefined;
  loading: boolean;
  error: string | undefined;
  rivalFilter: string;
  selectedId: string | undefined;
  nameOf: (playerId: string) => string | undefined;
  colorOf: (playerId: string) => string | undefined;
  /** A House's crest (cosmetic); its initial shows when unset. */
  crestOf?: (playerId: string) => CrestCosmeticId | undefined;
  techName: (techId: string) => string | undefined;
  nowMs: number;
  /** Your incoming and sent truce offers still open: a new-truce offer's row says the time it has left. */
  openTruceOffers?: readonly TruceRequest[];
  /** The read watermark when the Chronicle opened: losses after it are pinned to the top. */
  awaySince?: number | undefined;
  /** When this play session began: a loss after it happened while the player was here, not away. */
  awayUntil?: number | undefined;
  /** The latest respawn notice, so the headline can say the empire was wiped out and restarted. */
  respawn?: ChronicleRespawn | undefined;
  /** The server's welcome-back summary (client-welcome-back.ts). */
  welcomeBack?: WelcomeBackSummary | undefined;
  /** Where your regiments are now, for the "since you left" block. */
  regiments?: string | undefined;
  /** Marches ordered before this visit that have not reached their target. */
  openMarches?: readonly OpenMarch[];
  /** The treasury and the next Manifest's cost (client-hud-v2-chronicle-headline.ts). */
  manifest?: { gold: number; cost: number | undefined };
  /** Victory-path progress since the last visit (client-hud-v2-chronicle-progress.ts); none on a first visit. */
  progress?: readonly ProgressDelta[];
  /** How the rank changed since the last visit. */
  rankMove?: RankMove | undefined;
  /** Open resource survey clues (not yet researched); they outlive the timeline. */
  surveys?: readonly ChronicleSurvey[];
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Other empires a card involves, for the rival filter. */
export const cardCounterparties = (card: PersonalActivityCard, me: string): string[] => {
  switch (card.kind) {
    case "TERRITORY_FLIP_GROUP":
    case "COMBAT_GROUP":
      return card.counterpartyPlayerId ? [card.counterpartyPlayerId] : [];
    case "COMBAT":
      return [card.attackerId, card.defenderId].filter((id): id is string => Boolean(id) && id !== me);
    case "SIEGE":
      return card.attackerIds.filter((id) => id !== me);
    case "TOWN_CAPTURED":
    case "TOWN_LOST":
    case "DOCK_CAPTURED":
    case "DOCK_LOST":
    case "MUSTER_CAPTURED":
    case "MUSTER_LOST":
      return card.counterpartyPlayerId ? [card.counterpartyPlayerId] : [];
    case "DIPLOMACY":
    case "SUPPLY_ENDED":
      return [card.counterpartyPlayerId];
    default:
      return [];
  }
};

const dayKey = localDayKey;

/** "TODAY", "YESTERDAY" or a short date, relative to now. */
export const dayHeading = (at: number, nowMs: number): string => {
  if (dayKey(at) === dayKey(nowMs)) return "TODAY";
  if (dayKey(at) === dayKey(nowMs - 86_400_000)) return "YESTERDAY";
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase();
};

export const AWAY_RESULTS_HEADING = "YOUR RESULTS SINCE YOU LAST LOOKED";
const NIGHT_RESULTS_HEADING = "YOUR RESULTS WHILE YOU WERE AWAY";
export const AWAY_LOSSES_HEADING = "LOST WHILE YOU WERE AWAY";

type ChronicleGroup = { heading: string; cards: PersonalActivityCard[] };

/**
 * Day groups, newest first. With `awaySince`, what the player has not read yet
 * is lifted out first: what their own orders produced (builds finished, ground
 * and towns taken, waystations activated), then what was taken from them. A
 * returning player sees their plan working before the damage
 * (docs/visit-as-a-turn.md §2.1). Lifted cards are not repeated below.
 */
export const chronicleGroups = (
  cards: readonly PersonalActivityCard[], me: string, rivalFilter: string, nowMs: number, awaySince?: number, awayUntil?: number, resultsUntil?: number
): ChronicleGroup[] => {
  const groups: ChronicleGroup[] = [];
  const sorted = [...cards].sort((a, b) => b.occurredAt - a.occurredAt).filter((card) => !rivalFilter || cardCounterparties(card, me).includes(rivalFilter));
  const unread = (card: PersonalActivityCard): boolean => awaySince !== undefined && card.occurredAt > awaySince;
  // Your own failed attacks read as losses too, but nothing was taken from you while away.
  const ownAttack = (card: PersonalActivityCard): boolean =>
    (card.kind === "COMBAT" && card.attackerId === me) || (card.kind === "COMBAT_GROUP" && card.role === "ATTACKER");
  const isAwayResult = (card: PersonalActivityCard): boolean =>
    unread(card) && (resultsUntil === undefined || card.occurredAt <= resultsUntil) && (activityCardTone(card, me) === "gain" || card.kind === "BUILDING_COMPLETED" || card.kind === "WAYSTATION_ACTIVATED");
  // A loss while the player was in the game is not "lost while you were away" (2026-11-28 playtest: tiles taken
  // while Priya watched were filed there); it stays in its day.
  const whileAway = (card: PersonalActivityCard): boolean => awayUntil === undefined || card.occurredAt <= awayUntil;
  const isAwayLoss = (card: PersonalActivityCard): boolean => unread(card) && whileAway(card) && activityCardTone(card, me) === "loss" && !ownAttack(card);
  const awayResults = sorted.filter(isAwayResult);
  if (awayResults.length > 0) groups.push({ heading: AWAY_RESULTS_HEADING, cards: awayResults });
  const awayLosses = sorted.filter(isAwayLoss);
  if (awayLosses.length > 0) groups.push({ heading: AWAY_LOSSES_HEADING, cards: awayLosses });
  const lifted = groups.length;
  for (const card of sorted) {
    if (isAwayResult(card) || isAwayLoss(card)) continue;
    const heading = dayHeading(card.occurredAt, nowMs);
    const last = groups.length > lifted ? groups[groups.length - 1] : undefined;
    if (last && last.heading === heading) last.cards.push(card);
    else groups.push({ heading, cards: [card] });
  }
  return groups;
};

const TONE_CLASS = { gain: "gain", loss: "loss", hold: "hold", neutral: "neutral" } as const;

/**
 * Rows under a day heading show only the clock: the heading names the day, and
 * "yesterday 21:54" overflowed the 40px column into the glyph. The lifted
 * groups (results and losses since you last looked) span days, so their rows
 * stack a short day tag above the clock; the space keeps it readable as text.
 */
export const chronicleRowTimeHtml = (at: number, nowMs: number, dated: boolean): string => {
  const tag = dated ? shortDayTag(at, nowMs) : undefined;
  return `${tag ? `<span class="v2c-time-day">${tag}</span> ` : ""}${clockLabel(at)}`;
};

const rowHtml = (card: PersonalActivityCard, input: ChronicleInput, dated = false): string => {
  const tone = activityCardTone(card, input.me);
  const where = activityCardCoordinatesLabel(card);
  const whatHtml = scoutReportFindsHtml(card, input.nameOf) ?? esc(activityCardText(card, input.me, input.nameOf, input.techName, input.nowMs, input.openTruceOffers));
  const selected = card.id === input.selectedId ? " v2c-row-sel" : "";
  const coords = activityCardCoordinates(card);
  const show = coords
    ? `<button type="button" class="v2c-show" data-v2-chronicle-show="${esc(card.id)}" data-x="${coords.x}" data-y="${coords.y}">Show</button>`
    : "";
  return `<div class="v2c-row v2c-tone-${TONE_CLASS[tone]}${selected}">
    <span class="v2c-time">${chronicleRowTimeHtml(card.occurredAt, input.nowMs, dated)}</span>
    <span class="v2c-glyph" aria-hidden="true">${ACTIVITY_TONE_GLYPH[tone]}</span>
    <span class="v2c-text"><span class="v2c-what">${whatHtml}</span>${where ? `<span class="v2c-where">${esc(where)}</span>` : ""}</span>
    ${show}
  </div>`;
};

const crest = (name: string, color: string | undefined, charge: CrestCosmeticId | undefined): string =>
  `<span class="v2c-crest house-emblem" aria-hidden="true">${emblemFaceHtml(emblemInitial(name), charge, color ?? "#5a4828")}</span>`;

/** One rival's head-to-head line in words: "took 11 of your tiles · you held off 2 attacks". */
export const rivalTallyText = (r: NonNullable<PersonalActivityTimeline["rivals"]>[number]): string => {
  const tiles = (n: number): string => `${n} tile${n === 1 ? "" : "s"}`;
  const attacks = (n: number): string => `${n} attack${n === 1 ? "" : "s"}`;
  const parts: string[] = [];
  if (r.tilesLost > 0) parts.push(`took ${r.tilesLost} of your tiles`);
  if (r.tilesTaken > 0) parts.push(`you took ${tiles(r.tilesTaken)}`);
  if (r.attacksRepelled > 0) parts.push(`you held off ${attacks(r.attacksRepelled)}`);
  if (r.attacksFailed > 0) parts.push(`${attacks(r.attacksFailed)} of yours failed`);
  return parts.length > 0 ? parts.join(" · ") : "no ground changed hands";
};

const summaryHtml = (timeline: PersonalActivityTimeline, input: ChronicleInput): string => {
  const s = timeline.summary;
  const chip = (value: string, label: string, tone: string): string => `<span class="v2c-chip"><b class="v2c-${tone}">${value}</b><span>${label}</span></span>`;
  const chips = [
    // A zero is plain "0" in the neutral tone: a red "−0 lost" read like a loss on a quiet day.
    chip(s.tilesClaimed > 0 ? `+${s.tilesClaimed}` : "0", "claimed", s.tilesClaimed > 0 ? "gain" : "neutral"),
    chip(s.tilesLost > 0 ? `−${s.tilesLost}` : "0", "lost", s.tilesLost > 0 ? "loss" : "neutral"),
    // Towns taken and lost each get their own count: a net "+1 towns" read as how many towns you hold.
    ...(s.townsCaptured > 0 ? [chip(`+${s.townsCaptured}`, s.townsCaptured === 1 ? "town taken" : "towns taken", "gain")] : []),
    chip(s.townsLost > 0 ? `−${s.townsLost}` : "0", s.townsLost === 1 ? "town lost" : "towns lost", s.townsLost > 0 ? "loss" : "neutral"),
    chip(String(s.buildingsCompleted), "built", "neutral")
  ].join("");
  const rivals = (timeline.rivals ?? []).slice(0, 2).map((r) => {
    const name = input.nameOf(r.playerId) ?? "Empire";
    return `<span class="v2c-rival">${crest(name, input.colorOf(r.playerId), input.crestOf?.(r.playerId))}<b>${esc(name)}</b><span>${esc(rivalTallyText(r))}</span></span>`;
  }).join("");
  return `<div class="v2c-summary"><span class="v2c-summary-h">Last ${timelineSpanText(timeline)}</span><div class="v2c-chips">${chips}</div>${rivals}</div>`;
};

const filtersHtml = (timeline: PersonalActivityTimeline, input: ChronicleInput): string => {
  const ids = (timeline.rivals ?? []).map((r) => r.playerId);
  if (ids.length === 0) return "";
  const btn = (id: string, label: string): string =>
    `<button type="button" role="tab" class="v2c-filter${input.rivalFilter === id ? " v2c-filter-on" : ""}" aria-selected="${input.rivalFilter === id}" data-v2-chronicle-filter="${esc(id)}">${esc(label)}</button>`;
  return `<div class="v2c-filters" role="tablist" aria-label="Filter by rival">${btn("", "All")}${ids.map((id) => btn(id, input.nameOf(id) ?? "Empire")).join("")}</div>`;
};

/** Title, close and (when given) the Yours / World / Updates tabs. */
export const chronicleHeadHtml = (tabs = ""): string =>
  `<div class="v2c-head"><span class="v2c-title">Chronicle</span><span class="v2s-hint">${SCREEN_HINTS.chronicle ?? ""}</span><button type="button" class="v2c-close" data-v2-close aria-label="Close Chronicle"><span class="v2-key-hint">Esc </span>✕</button></div>${tabs}`;

export const chronicleHtml = (input: ChronicleInput, tabs = ""): string => {
  const head = chronicleHeadHtml(tabs);
  // Clues are not about rivals: a rival filter hides them.
  const openSurveys = input.rivalFilter ? [] : input.surveys ?? [];
  const timeline = input.timeline;
  if (!timeline) {
    const msg = input.error ?? (input.loading ? "Loading…" : "No activity yet");
    return `${head}${chronicleSurveysHtml(openSurveys)}<div class="v2s-empty">${esc(msg)}</div>`;
  }
  // After a night away the lifted groups start when the player left, as the headline does.
  const newsSince = input.awaySince === undefined ? undefined : awayNewsSince(input.awaySince, input.welcomeBack);
  const groups = chronicleGroups(timeline.cards, input.me, input.rivalFilter, input.nowMs, newsSince, input.awayUntil, input.awaySince === undefined ? undefined : awayNewsUntil(input.awaySince, input.welcomeBack));
  // Lifted groups (unread results and losses) span days, so their rows name the day.
  const isLifted = (g: ChronicleGroup): boolean => g.heading === AWAY_RESULTS_HEADING || g.heading === AWAY_LOSSES_HEADING;
  const groupHtml = (g: ChronicleGroup): string =>
    `<div class="v2c-day${g.heading === AWAY_LOSSES_HEADING ? " v2c-day-away" : g.heading === AWAY_RESULTS_HEADING ? " v2c-day-results" : ""}">${g.heading === AWAY_RESULTS_HEADING && newsSince !== input.awaySince ? NIGHT_RESULTS_HEADING : g.heading}</div>${g.cards.map((c) => rowHtml(c, input, isLifted(g))).join("")}`;
  // Progress is about the player's own standing, so a rival filter hides it. It sits in the scrolling list, after
  // the unread results and losses: above the list it left a short phone one visible row.
  const progress = input.rivalFilter ? "" : chronicleProgressHtml(input.progress ?? []);
  const rankMove = input.rivalFilter ? "" : chronicleRankHtml(input.rankMove);
  const days = groups.filter((g) => !isLifted(g));
  const list = groups.length > 0 || progress
    ? `${groups.filter(isLifted).map(groupHtml).join("")}${progress}${days.map(groupHtml).join("")}`
    : `<div class="v2s-empty">No activity in the last ${timelineSpanText(timeline)}</div>`;
  // A returning player gets a short "since you left" headline above everything else, then truces and offers that lapsed.
  const headline = input.awaySince === undefined
    ? rankMove
    : chronicleHeadlineHtml({ me: input.me, timeline, awaySince: input.awaySince, respawn: input.respawn, nameOf: input.nameOf, welcomeBack: input.welcomeBack, regiments: input.regiments, openMarches: input.openMarches, manifest: input.manifest })
      + rankMove
      + awayDiplomacyHtml({ me: input.me, cards: timeline.cards, awaySince: input.awaySince, awayUntil: input.awayUntil, nameOf: input.nameOf });
  // The headline, tallies and rival filters scroll with the list: pinned above it they took half a phone sheet and
  // left the events a strip (playtest 2026-11-28). The filters stick to the top of the list once scrolled to.
  return `${head}<div class="v2c-list" data-v2-scroll="chronicle">${headline}${summaryHtml(timeline, input)}${filtersHtml(timeline, input)}${chronicleSurveysHtml(openSurveys)}${list}</div>`;
};
