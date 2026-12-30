// Client half of the simulation's WELCOME_BACK message (sent once per visit by
// SubscribePlayer, apps/simulation/src/runtime-passive-income.ts
// welcomeBackSummaryForPlayer): what the empire did on its own while the player
// was away. Coin kept arriving the whole time, so on return the treasury had
// jumped far past the listed rate with nothing saying why (Playtest Run 5).
// The Chronicle's "Since you last looked" card folds it in as one line.
//
// Held here rather than on ClientState (at its 500-line budget): one summary,
// replaced by each newer one, so nothing grows. The server sends it once, so
// this browser keeps the newest for each House and contest: a page reloaded a moment after
// opening lost the night, and the report opened with the player's own work
// from the evening before (fast playtest run 11, pt-oldphone and pt-explorer).

import { listNames } from "../client-activity-dashboard/client-activity-dashboard-names.js";
import type { ClientState } from "../client-state/client-state.js";
import { storageGet, storageSet } from "../client-state/client-storage.js";

/** Land and towns when the player left and now, and who took the most tiles (server: welcome-back/away-land.ts). */
export type AwayLandReport = {
  tilesBefore: number;
  tilesNow: number;
  townsBefore: number;
  townsNow: number;
  takenBy: Array<{ playerId: string; tiles: number }>;
};

export type WelcomeBackSummary = {
  elapsedMs: number;
  goldEarned: number;
  manpowerRefilled: number;
  flagsDrawn: number;
  /** Standing regiments destroyed while away; absent when none. */
  regimentsLost?: number;
  incomeCapped: boolean;
  /** Only after more than 36h away: the activity list below it reaches no further back. */
  land?: AwayLandReport;
  /** Server time the summary was made; a replayed copy carries the same value. */
  at: number;
};

let latest: WelcomeBackSummary | undefined;
/** Whose summary is held (welcomeBackKey); the stored copy is read once, when a House is first asked about. */
let heldFor = "";

const STORAGE_KEY = "border-empires-welcome-back-v1";
/** A few minutes' absence this soon after a night's is the same visit, reloaded: it must not replace the night. */
const SAME_VISIT_MS = 30 * 60_000;
const RELOAD_ABSENCE_MS = 5 * 60_000;

const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, value) : 0);

const landReport = (value: unknown): AwayLandReport | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const takenBy = (Array.isArray(raw.takenBy) ? raw.takenBy : [])
    .filter((entry): entry is { playerId: string; tiles: number } => typeof entry?.playerId === "string" && num(entry.tiles) >= 1)
    .map((entry) => ({ playerId: entry.playerId, tiles: entry.tiles }));
  return { tilesBefore: num(raw.tilesBefore), tilesNow: num(raw.tilesNow), townsBefore: num(raw.townsBefore), townsNow: num(raw.townsNow), takenBy };
};

const parseSummary = (msg: Record<string, unknown>, receivedAt: number): WelcomeBackSummary | undefined => {
  if (typeof msg.elapsedMs !== "number") return undefined;
  // Older servers sent no `at`: stamp the arrival time instead.
  const at = typeof msg.at === "number" && Number.isFinite(msg.at) ? msg.at : receivedAt;
  const land = landReport(msg.land);
  return {
    elapsedMs: num(msg.elapsedMs),
    goldEarned: num(msg.goldEarned),
    manpowerRefilled: num(msg.manpowerRefilled),
    flagsDrawn: num(msg.flagsDrawn),
    ...(num(msg.regimentsLost) >= 1 ? { regimentsLost: num(msg.regimentsLost) } : {}),
    incomeCapped: msg.incomeCapped === true,
    ...(land ? { land } : {}),
    at
  };
};

/** One record per contest and House; undefined until INIT has named both. */
export const welcomeBackKey = (state: Pick<ClientState, "me" | "bridgeDebugSeasonId">): string | undefined =>
  state.me && state.bridgeDebugSeasonId ? `${state.bridgeDebugSeasonId}|${state.me}` : undefined;

const readStored = (key: string): WelcomeBackSummary | undefined => {
  try {
    const raw: unknown = JSON.parse(storageGet(`${STORAGE_KEY}:${key}`) ?? "null");
    return raw && typeof raw === "object" ? parseSummary(raw as Record<string, unknown>, 0) : undefined;
  } catch {
    return undefined;
  }
};

const replaces = (held: WelcomeBackSummary | undefined, next: WelcomeBackSummary): boolean =>
  !held || (next.at > held.at && !(held.elapsedMs >= LONG_ABSENCE_MS && next.elapsedMs < RELOAD_ABSENCE_MS && next.at - held.at < SAME_VISIT_MS));

const store = (summary: WelcomeBackSummary): void => {
  if (heldFor) storageSet(`${STORAGE_KEY}:${heldFor}`, JSON.stringify(summary));
};

/**
 * Switches to `key`'s summary. The bulk socket's copy comes before INIT says who we are: once that is known, the one
 * already here meets the stored one under the same rule, and is saved if it stays.
 */
const holdFor = (key: string | undefined): void => {
  if (!key || key === heldFor) return;
  const early = heldFor ? undefined : latest;
  heldFor = key;
  latest = readStored(key);
  if (early && replaces(latest, early)) {
    latest = early;
    store(early);
  }
};

/** Parses and keeps a WELCOME_BACK message. False when it is malformed, not newer than the one held, or only a reload. */
export const applyWelcomeBackMessage = (msg: Record<string, unknown>, receivedAt = Date.now(), key?: string): boolean => {
  if (msg.type !== "WELCOME_BACK") return false;
  const next = parseSummary(msg, receivedAt);
  if (!next) return false;
  holdFor(key);
  if (!replaces(latest, next)) return false;
  latest = next;
  store(next);
  return true;
};

export const latestWelcomeBack = (key?: string): WelcomeBackSummary | undefined => {
  holdFor(key);
  return latest;
};

/** Test seam: forgets what is in memory, as a page reload does. */
export const resetWelcomeBack = (): void => {
  latest = undefined;
  heldFor = "";
};

/** An absence this long is a night away: the Chronicle opens for it even when nothing happened. */
export const LONG_ABSENCE_MS = 8 * 60 * 60_000;

/** True when the summary is news (made after `seenAt`), covers a night and has something that came in. */
export const longAbsenceUnseen = (summary: WelcomeBackSummary | undefined, seenAt: number): boolean =>
  summary !== undefined && summary.at > seenAt && summary.elapsedMs >= LONG_ABSENCE_MS && (summary.goldEarned >= 1 || summary.manpowerRefilled >= 1);

/**
 * Where the news starts: when the player left, after a night away, else the read watermark. The report ran from the last
 * look, so it opened with their own work from the evening before: "+439 tiles" over a night that had lost 115 (fast
 * playtest run 9, pt-explorer and pt-grandparent).
 */
export const awayNewsSince = (awaySince: number, summary: WelcomeBackSummary | undefined): number =>
  summary !== undefined && summary.at > awaySince && summary.elapsedMs >= LONG_ABSENCE_MS ? Math.max(awaySince, summary.at - summary.elapsedMs) : awaySince;

/**
 * Where the night's news ends: when the player came back. Tiles they took in the half hour before opening the Chronicle
 * were not taken while they were away. Undefined when the news runs from the last look instead.
 */
export const awayNewsUntil = (awaySince: number, summary: WelcomeBackSummary | undefined): number | undefined =>
  awayNewsSince(awaySince, summary) > awaySince ? summary?.at : undefined;

/** "45m", "9h", "2d 3h". */
export const awayDurationText = (ms: number): string => {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest > 0 ? `${days}d ${rest}h` : `${days}d`;
};

const count = (n: number): string => Math.floor(n).toLocaleString("en-US");

/**
 * "Since you left: land 140 → 96 tiles · towns 5 → 4." and "Taken since you left by Varn (31) and Oska (9)."; none when
 * nothing changed. Each names its period: the lines around them can cover the last 36 hours only.
 */
export const awayLandLines = (land: AwayLandReport | undefined, nameOf: (playerId: string) => string | undefined): string[] => {
  if (!land) return [];
  const parts: string[] = [];
  if (land.tilesBefore !== land.tilesNow) parts.push(`land ${count(land.tilesBefore)} → ${count(land.tilesNow)} tiles`);
  if (land.townsBefore !== land.townsNow) parts.push(`towns ${count(land.townsBefore)} → ${count(land.townsNow)}`);
  const lines = parts.length > 0 ? [`Since you left: ${parts.join(" · ")}.`] : [];
  if (land.takenBy.length > 0) lines.push(`Taken since you left by ${listNames(land.takenBy.map((entry) => `${nameOf(entry.playerId) ?? "a rival House"} (${count(entry.tiles)})`))}.`);
  return lines;
};

/**
 * The card's lines: what came in while away, then a note when coin stopped at
 * the 24h limit. None when nothing came in and nothing was capped.
 */
export const welcomeBackLines = (summary: WelcomeBackSummary | undefined, nameOf: (playerId: string) => string | undefined = () => undefined): string[] => {
  if (!summary) return [];
  const parts: string[] = [];
  if (summary.goldEarned >= 1) parts.push(`+${count(summary.goldEarned)} coin`);
  if (summary.manpowerRefilled >= 1) parts.push(`+${count(summary.manpowerRefilled)} manpower`);
  if (summary.flagsDrawn >= 1) parts.push(`${count(summary.flagsDrawn)} manpower to flags`);
  const lines: string[] = [];
  if (parts.length > 0) lines.push(`Away ${awayDurationText(summary.elapsedMs)}: ${parts.join(" · ")}.`);
  if (summary.incomeCapped) lines.push("Coin stopped after 24h away.");
  if (summary.regimentsLost) lines.push(`${count(summary.regimentsLost)} ${summary.regimentsLost === 1 ? "regiment" : "regiments"} destroyed.`);
  lines.push(...awayLandLines(summary.land, nameOf));
  return lines;
};
