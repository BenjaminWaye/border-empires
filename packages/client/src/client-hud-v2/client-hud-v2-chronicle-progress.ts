// Progress deltas for the Chronicle's report: how far the player's victory paths moved since their last
// visit ("Maritime Supremacy 31% → 36%", docs/visit-as-a-turn.md §2.1). The server keeps no history of
// path progress, so the previous visit's figures are remembered in this browser, per contest and House.
// A first visit (or a new device) has nothing to compare with and shows no block.

import type { ClientState } from "../client-state/client-state.js";
import { storageGet, storageSet } from "../client-state/client-storage.js";
import type { SeasonVictoryObjectiveView } from "../client-types.js";
import { ownRank, ownScore } from "../client-rank-notice/client-rank-notice.js";
import { selfShare } from "./client-hud-v2-ranks.js";

/** The player's own share (0..1) of each victory path, and their rank, at one moment. */
export type ProgressSnapshot = { at: number; paths: Record<string, number>; rank?: number; score?: number };

export type RankMove = { before: number; now: number; score?: { before: number; now: number } };

/** What is kept in storage: the figures the current visit compares against, and the newest ones seen. */
export type StoredVisitProgress = { key: string; baseline?: ProgressSnapshot | undefined; latest?: ProgressSnapshot | undefined };

export type ProgressDelta = { id: string; name: string; beforePct: number; nowPct: number };

/** Nothing recorded for this long (the app was closed or hidden) ends a visit: the newest remembered figures become the baseline. */
export const VISIT_GAP_MS = 30 * 60_000;
/** The block lists the paths that moved most; more would push the timeline off a phone screen. */
export const PROGRESS_DELTA_CAP = 3;

const STORAGE_KEY = "border-empires-visit-progress-v1";

export const progressSnapshot = (objectives: readonly SeasonVictoryObjectiveView[], me: string, nowMs: number): ProgressSnapshot => {
  const paths: Record<string, number> = {};
  for (const objective of objectives) {
    const share = selfShare(objective, me);
    if (share !== undefined) paths[objective.id] = share;
  }
  return { at: nowMs, paths };
};

/**
 * The stored record as figures are about to be recorded. Another contest or House starts empty. After
 * VISIT_GAP_MS with nothing recorded, the newest remembered figures become what this visit is compared
 * against; within a visit the baseline stays put, so the deltas do not vanish on a second look.
 */
export const rotateVisitProgress = (stored: StoredVisitProgress | undefined, key: string, nowMs: number): StoredVisitProgress => {
  if (!stored || stored.key !== key) return { key };
  if (stored.latest && nowMs - stored.latest.at > VISIT_GAP_MS) return { key, baseline: stored.latest, latest: stored.latest };
  return stored;
};

/** Paths whose whole-percent figure changed since the baseline, biggest move first. */
export const progressDeltas = (baseline: ProgressSnapshot | undefined, objectives: readonly SeasonVictoryObjectiveView[], me: string): ProgressDelta[] => {
  if (!baseline) return [];
  const deltas: ProgressDelta[] = [];
  for (const objective of objectives) {
    const before = baseline.paths[objective.id];
    const now = selfShare(objective, me);
    if (before === undefined || now === undefined) continue;
    const beforePct = Math.round(before * 100);
    const nowPct = Math.round(now * 100);
    if (beforePct !== nowPct) deltas.push({ id: objective.id, name: objective.name, beforePct, nowPct });
  }
  return deltas.sort((a, b) => Math.abs(b.nowPct - b.beforePct) - Math.abs(a.nowPct - a.beforePct)).slice(0, PROGRESS_DELTA_CAP);
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const fmtScore = (score: number): string => Math.round(score).toLocaleString("en-US");

/** Why, as far as the scores say: "Rank fell, no reason given" was the most repeated complaint of run 12. */
export const rankScoreText = ({ before, now, score }: RankMove): string => {
  if (!score) return "";
  const [was, is] = [fmtScore(score.before), fmtScore(score.now)];
  const text = was === is ? `Your score is still ${is}` : `Your score ${was} → ${is}`;
  return now > before && score.now >= score.before ? `${text} · other Houses grew faster` : text;
};

/**
 * The rank move, one row right under the headline. Dropping three places overnight was told nowhere (fast playtest
 * run 10, pt-warlord); under every unread result it was still missed (run 11, pt-oldphone). A lower number is better.
 */
export const chronicleRankHtml = (rank: RankMove | undefined): string => rank
  ? `<button type="button" class="v2c-progress v2c-rank-move" data-hud-v2-open="ranks" title="Open Ranks"><span class="v2c-progress-row"><span>Rank since your last visit</span><b class="${rank.now < rank.before ? "v2c-gain" : "v2c-loss"}">#${rank.before} → #${rank.now}</b></span>${rank.score ? `<span class="v2c-rank-why">${esc(rankScoreText(rank))}</span>` : ""}</button>`
  : "";

/** The progress block (one button that opens Ranks), or "" when no path moved. */
export const chronicleProgressHtml = (deltas: readonly ProgressDelta[]): string => {
  if (deltas.length === 0) return "";
  const rows = deltas.map((d) =>
    `<span class="v2c-progress-row"><span>${esc(d.name)}</span><b class="${d.nowPct > d.beforePct ? "v2c-gain" : "v2c-loss"}">${d.beforePct}% → ${d.nowPct}%</b></span>`
  ).join("");
  return `<button type="button" class="v2c-progress" data-hud-v2-open="ranks" title="Open Ranks"><span class="v2c-progress-h">SINCE YOUR LAST VISIT</span>${rows}</button>`;
};

const isSnapshot = (value: unknown): value is ProgressSnapshot => {
  if (typeof value !== "object" || value === null) return false;
  const { at, paths, rank, score } = value as { at?: unknown; paths?: unknown; rank?: unknown; score?: unknown };
  return typeof at === "number" && (rank === undefined || typeof rank === "number") && (score === undefined || typeof score === "number") && typeof paths === "object" && paths !== null && Object.values(paths).every((share) => typeof share === "number");
};

/** Storage text to a record; anything malformed reads as nothing remembered. */
export const parseStoredVisitProgress = (raw: string | null): StoredVisitProgress | undefined => {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as { key?: unknown; baseline?: unknown; latest?: unknown };
    if (typeof value.key !== "string") return undefined;
    return { key: value.key, ...(isSnapshot(value.baseline) ? { baseline: value.baseline } : {}), ...(isSnapshot(value.latest) ? { latest: value.latest } : {}) };
  } catch {
    return undefined;
  }
};

type ProgressState = Pick<ClientState, "me" | "bridgeDebugSeasonId" | "seasonVictory" | "leaderboard">;

const visitKey = (state: ProgressState): string | undefined => (state.me && state.bridgeDebugSeasonId ? `${state.bridgeDebugSeasonId}|${state.me}` : undefined);

/** One record per contest and House, so two Houses on one browser do not wipe each other's figures. */
const storageKeyFor = (key: string): string => `${STORAGE_KEY}:${key}`;

/** The figures are re-read this often while the game is on screen. */
export const RECORD_EVERY_MS = 60_000;

let visit: StoredVisitProgress | undefined;
let recordedAt = 0;
/** The last record was made before the victory race arrived. */
let recordedWithoutRace = false;

/** Test-only: forget the visit held in memory (as a page reload does). */
export const resetVisitProgressForTests = (): void => { visit = undefined; recordedAt = 0; recordedWithoutRace = false; };

/**
 * Called from the HUD's frame loop while the game is on screen, whether or not the Chronicle is open:
 * remembers the current figures about once a minute. A visit ends when nothing was recorded for
 * VISIT_GAP_MS (the app was closed or hidden); the last figures of that visit then become what the next
 * one is compared against. So the block shows what moved while the player was away, not what they
 * moved themselves between two looks at the Chronicle.
 */
export const recordVisitProgress = (state: ProgressState, nowMs: number, visible = true): void => {
  const key = visitKey(state);
  if (!key || !visible) return;
  const rank = ownRank(state);
  const score = ownScore(state);
  // The standings can arrive after the victory race: whichever comes second is remembered at once.
  const rankIsNews = rank !== undefined && visit?.latest?.rank === undefined;
  const raceIsNews = recordedWithoutRace && state.seasonVictory.length > 0;
  if (visit?.key === key && !rankIsNews && !raceIsNews && nowMs >= recordedAt && nowMs - recordedAt < RECORD_EVERY_MS) return;
  const current = progressSnapshot(state.seasonVictory, state.me, nowMs);
  const noPaths = Object.keys(current.paths).length === 0;
  // A House on no victory path still has a rank to remember (fast playtest run 11, pt-oldphone).
  if (noPaths && rank === undefined) return;
  const held = visit?.key === key ? visit : parseStoredVisitProgress(storageGet(storageKeyFor(key)));
  const rotated = rotateVisitProgress(held, key, nowMs);
  // The victory race arrives after INIT: an empty snapshot must not overwrite remembered figures.
  if (noPaths && rotated.latest) current.paths = rotated.latest.paths;
  visit = { ...rotated, latest: { ...current, ...(rank === undefined ? {} : { rank }), ...(score === undefined ? {} : { score }) } };
  recordedAt = nowMs;
  recordedWithoutRace = state.seasonVictory.length === 0;
  storageSet(storageKeyFor(key), JSON.stringify(visit));
};

/** The deltas to show now: the current figures against the end of the previous visit. */
export const chronicleProgressForState = (state: ProgressState): ProgressDelta[] =>
  visit && visit.key === visitKey(state) ? progressDeltas(visit.baseline, state.seasonVictory, state.me) : [];

/** The player's rank now against the end of the previous visit, or undefined when it is the same or unknown. */
export const chronicleRankMove = (state: ProgressState): RankMove | undefined => {
  const baseline = visit && visit.key === visitKey(state) ? visit.baseline : undefined;
  const before = baseline?.rank;
  const score = ownScore(state);
  const now = ownRank(state);
  return before === undefined || now === undefined || before === now ? undefined
    : { before, now, ...(baseline?.score === undefined || score === undefined ? {} : { score: { before: baseline.score, now: score } }) };
};
