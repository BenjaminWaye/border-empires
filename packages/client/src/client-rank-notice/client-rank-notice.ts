// "#36 → #33" on the Ranks bubble after the player's rank improves during a visit. One notice per run of
// captures: a new rank has to hold before it counts. The first rank seen after an INIT (sign-in or
// reconnect) is only the starting point, so loading the game never shows one.
import type { ClientState } from "../client-state/client-state.js";

/** A better rank has to hold this long, so a run of captures gives one notice. */
export const RANK_GAIN_SETTLE_MS = 12_000;
/** A worse rank has to hold this long to become the new starting point: two Houses trading places stay quiet. */
export const RANK_DROP_SETTLE_MS = 60_000;
export const RANK_NOTICE_MS = 10_000;

type RankState = Pick<ClientState, "me" | "leaderboard">;
type RankTrack = { settled: number; latest: number; latestSince: number; notice?: { text: string; until: number } };

const tracks = new WeakMap<object, RankTrack>();

const ownRank = (state: RankState): number | undefined => {
  const { overall, selfOverall } = state.leaderboard;
  return (selfOverall?.id === state.me ? selfOverall : overall.find((entry) => entry.id === state.me))?.rank;
};

/** Forgets the visit's rank: at INIT and at a new season. */
export const resetRankNotice = (state: object): void => void tracks.delete(state);

/** Reads the player's rank from a live standings push. */
export const observeOwnRank = (state: RankState, nowMs: number): void => {
  const rank = ownRank(state);
  if (typeof rank !== "number" || !Number.isFinite(rank) || rank < 1) return;
  const track = tracks.get(state);
  if (!track) tracks.set(state, { settled: rank, latest: rank, latestSince: nowMs });
  else if (rank !== track.latest) Object.assign(track, { latest: rank, latestSince: nowMs });
};

/** The notice to show now, if any. Settles a rank that has held long enough. */
export const rankNoticeText = (state: object, nowMs: number): string | undefined => {
  const track = tracks.get(state);
  if (!track) return undefined;
  const held = nowMs - track.latestSince;
  if (track.latest < track.settled && held >= RANK_GAIN_SETTLE_MS) {
    track.notice = { text: `#${track.settled} → #${track.latest}`, until: nowMs + RANK_NOTICE_MS };
    track.settled = track.latest;
  } else if (track.latest > track.settled && held >= RANK_DROP_SETTLE_MS) {
    track.settled = track.latest;
  }
  return track.notice && nowMs < track.notice.until ? track.notice.text : undefined;
};
