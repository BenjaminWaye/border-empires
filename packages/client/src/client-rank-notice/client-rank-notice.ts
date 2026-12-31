// "#36 → #33 · past Umberly" on the Ranks bubble after the player's rank improves during a visit, and "#33 → #35 · others grew faster" if it then falls back. One notice per run of
// captures: a new rank has to hold before it counts. The first rank seen after an INIT (sign-in or
// reconnect) is only the starting point, so loading the game never shows one.
import type { ClientState } from "../client-state/client-state.js";

/** A better rank has to hold this long, so a run of captures gives one notice. */
export const RANK_GAIN_SETTLE_MS = 12_000;
/** A worse rank has to hold this long to become the new starting point: two Houses trading places stay quiet. */
export const RANK_DROP_SETTLE_MS = 60_000;
export const RANK_NOTICE_MS = 10_000;

type RankState = Pick<ClientState, "me" | "leaderboard">;
/** `ahead`: the Houses above ours at the settled rank. `passed`: the best-placed of them that is below us now. */
type RankTrack = { settled: number; /** Our score at the settled rank. */ settledScore: number | undefined; latest: number; latestSince: number; ahead: ReadonlySet<string>; aheadNow: ReadonlySet<string>; score?: number | undefined; passed?: string | undefined; announced?: boolean; notice?: { text: string; until: number } };

const tracks = new WeakMap<object, RankTrack>();

/** Our rank in the live standings, or undefined while unknown. */
const ownEntry = (state: RankState) => {
  const { overall, selfOverall } = state.leaderboard;
  return selfOverall?.id === state.me ? selfOverall : overall.find((entry) => entry.id === state.me);
};
export const ownRank = (state: RankState): number | undefined => ownEntry(state)?.rank;
export const ownScore = (state: RankState): number | undefined => ownEntry(state)?.score;

const PASSED_NAME_MAX = 16;

const housesAhead = (state: RankState, rank: number): Set<string> =>
  new Set(state.leaderboard.overall.filter((entry) => entry.id !== state.me && entry.rank < rank).map((entry) => entry.id));

/** The best-placed House that was above us at the settled rank and is below us now, short enough for the note. */
const passedHouse = (state: RankState, ahead: ReadonlySet<string>, rank: number): string | undefined => {
  const best = state.leaderboard.overall.filter((entry) => ahead.has(entry.id) && entry.rank > rank).sort((a, b) => a.rank - b.rank)[0];
  const name = best?.name.replace(/^House /, "");
  return name && name.length > PASSED_NAME_MAX ? `${name.slice(0, PASSED_NAME_MAX - 1)}…` : name;
};

/** Forgets the visit's rank: at INIT and at a new season. */
export const resetRankNotice = (state: object): void => void tracks.delete(state);

/** Reads the player's rank from a live standings push. */
export const observeOwnRank = (state: RankState, nowMs: number): void => {
  const rank = ownRank(state);
  if (typeof rank !== "number" || !Number.isFinite(rank) || rank < 1) return;
  const track = tracks.get(state);
  const aheadNow = housesAhead(state, rank);
  if (!track) return void tracks.set(state, { settled: rank, settledScore: ownScore(state), latest: rank, latestSince: nowMs, ahead: aheadNow, aheadNow });
  track.aheadNow = aheadNow;
  track.passed = passedHouse(state, track.ahead, rank);
  track.score = ownScore(state);
  if (rank !== track.latest) Object.assign(track, { latest: rank, latestSince: nowMs });
};

/** The notice to show now, if any. Settles a rank that has held long enough. */
export const rankNoticeText = (state: object, nowMs: number): string | undefined => {
  const track = tracks.get(state);
  if (!track) return undefined;
  const held = nowMs - track.latestSince;
  if (track.latest < track.settled && held >= RANK_GAIN_SETTLE_MS) {
    track.notice = { text: `#${track.settled} → #${track.latest}${track.passed ? ` · past ${track.passed}` : ""}`, until: nowMs + RANK_NOTICE_MS };
    Object.assign(track, { settled: track.latest, settledScore: track.score, ahead: track.aheadNow, announced: true });
  } else if (track.latest > track.settled && held >= RANK_DROP_SETTLE_MS) {
    // Told "#19 → #15", then found #22 on Ranks (fast playtest run 6, pt-warlord): a rank we announced is corrected.
    // After a won war it read as a punishment (run 13, pt-warlord): with our score no lower, it was the others who grew.
    const outgrown = track.score !== undefined && track.settledScore !== undefined && track.score >= track.settledScore;
    if (track.announced) track.notice = { text: `#${track.settled} → #${track.latest}${outgrown ? " · others grew faster" : ""}`, until: nowMs + RANK_NOTICE_MS };
    Object.assign(track, { settled: track.latest, settledScore: track.score, ahead: track.aheadNow });
  }
  return track.notice && nowMs < track.notice.until ? track.notice.text : undefined;
};
