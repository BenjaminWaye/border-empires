import { MAX_SCORCH_MARKS, SCORCH_MARK_LIFETIME_MS, isPermanentScorchMark, isScorchMarkLive, parseScorchMark, type ScorchMark } from "@border-empires/shared";
import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";

// Client memory of scorched ground (packages/shared/src/scorch-marks/): every
// Sky Dock bombardment hit and Sovereign Siege Engine strike leaves a burn
// every player sees for 24 h; a Worldbreaker crater stays for the season. Live marks arrive as a SCORCH_MARKS broadcast;
// marks burnt while this client was away are backfilled from the gateway on
// every INIT. Drawn by both map renderers (client-map-3d-scorch-marks/ and
// the 2D field-fx pass). One mark per tile, at most MAX_SCORCH_MARKS kept.

export type ScorchMarkState = {
  scorchMarks: Map<string, ScorchMark>;
};

export const createInitialScorchMarkState = (): ScorchMarkState => ({ scorchMarks: new Map() });

/** The last stretch of a mark's life over which it weathers away instead of vanishing. */
export const SCORCH_MARK_FADE_MS = 3 * 60 * 60_000;

const keyOf = (mark: Pick<ScorchMark, "x" | "y">): string => `${mark.x},${mark.y}`;

const prune = (state: ScorchMarkState, nowMs: number): void => {
  for (const [key, mark] of state.scorchMarks) {
    if (!isScorchMarkLive(mark, nowMs)) state.scorchMarks.delete(key);
  }
  // Map order is oldest-first because applyScorchMarks re-inserts refreshed marks; craters are never evicted.
  for (const [key, mark] of state.scorchMarks) {
    if (state.scorchMarks.size <= MAX_SCORCH_MARKS) break;
    if (!isPermanentScorchMark(mark)) state.scorchMarks.delete(key);
  }
};

/** Adds untrusted marks (from a broadcast or the history fetch). Returns true when anything changed. */
export const applyScorchMarks = (state: ScorchMarkState, rawMarks: unknown, nowMs: number): boolean => {
  if (!Array.isArray(rawMarks)) return false;
  let changed = false;
  for (const raw of rawMarks) {
    const mark = parseScorchMark(raw);
    if (!mark || !isScorchMarkLive(mark, nowMs)) continue;
    const key = keyOf(mark);
    const existing = state.scorchMarks.get(key);
    // A later burn on a crater's tile must not turn the season-long crater back into a 24 h burn.
    if (existing && (existing.occurredAt >= mark.occurredAt || (isPermanentScorchMark(existing) && !isPermanentScorchMark(mark)))) continue;
    state.scorchMarks.delete(key);
    state.scorchMarks.set(key, mark);
    changed = true;
  }
  prune(state, nowMs);
  return changed;
};

/** Marks still burning at `nowMs`, expired ones dropped. */
export const liveScorchMarks = (state: ScorchMarkState, nowMs: number): Iterable<ScorchMark> => {
  prune(state, nowMs);
  return state.scorchMarks.values();
};

/** 1 for most of a mark's life, easing to 0 over its last SCORCH_MARK_FADE_MS; a crater stays at 1. */
export const scorchMarkStrength = (mark: Pick<ScorchMark, "occurredAt"> & { readonly source?: ScorchMark["source"] }, nowMs: number): number => {
  if (isPermanentScorchMark(mark)) return 1;
  const remaining = SCORCH_MARK_LIFETIME_MS - (nowMs - mark.occurredAt);
  if (remaining <= 0) return 0;
  return Math.min(1, remaining / SCORCH_MARK_FADE_MS);
};

/** Stable per-tile pseudo-random 0..1, so each burn keeps its own shape and turn between frames. */
export const scorchMarkHash = (x: number, y: number, salt = 0): number => {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Backfills marks burnt while this client was away. Public route, see
// apps/realtime-gateway/src/scorch-marks/scorch-mark-routes.ts.
export const backfillScorchMarks = (state: ScorchMarkState, wsUrl: string, fetchImpl: typeof fetch = fetch): Promise<void> =>
  fetchImpl(`${rallyApiOrigin(wsUrl)}/world-events/scorch-marks`)
    .then(async (response) => {
      if (!response.ok) return;
      const body = (await response.json()) as { ok?: boolean; marks?: unknown };
      if (body.ok) applyScorchMarks(state, body.marks, Date.now());
    })
    .catch(() => undefined);
