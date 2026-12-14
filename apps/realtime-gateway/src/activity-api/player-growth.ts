// Diffs the live leaderboard against each player's stored "yesterday"
// baseline (player-growth-baseline-store.ts) to produce day-over-day growth
// numbers for daily-story.ts's ECONOMY_BOOM/MANPOWER_SURGE events. A
// baseline is rolled forward (to today's values) at most once per
// GROWTH_BASELINE_ROLL_INTERVAL_MS -- reads always diff against whatever
// baseline is currently stored, so growth is visible continuously through
// the day, not just once when the roll happens.
import type { DailyStoryEvent, LeaderboardOverallEntry, PlayerGrowthDelta } from "@border-empires/game-domain";

import type { PlayerGrowthBaselineStore } from "../player-growth-baseline-store/player-growth-baseline-store.js";
import { normalizeSignificance, SIGNIFICANCE_SCALE } from "./daily-story-significance.js";
import { formatCount, story } from "./daily-story-text.js";

export const GROWTH_BASELINE_ROLL_INTERVAL_MS = 24 * 60 * 60_000;

type PlayerNameResolver = (playerId: string) => string;

export const computePlayerGrowth = async (
  store: PlayerGrowthBaselineStore,
  powerScore: LeaderboardOverallEntry[],
  nameFor: PlayerNameResolver,
  now: number
): Promise<PlayerGrowthDelta[]> => {
  const deltas: PlayerGrowthDelta[] = [];
  for (const entry of powerScore) {
    const baseline = await store.get(entry.id);
    if (baseline) {
      deltas.push({
        playerId: entry.id,
        playerName: nameFor(entry.id),
        incomePerMinute: entry.incomePerMinute,
        incomePerMinuteDelta: entry.incomePerMinute - baseline.incomePerMinute,
        manpowerCap: entry.manpowerCap,
        manpowerCapDelta: entry.manpowerCap - baseline.manpowerCap,
        baselineAt: baseline.recordedAt
      });
    }
    if (!baseline || now - baseline.recordedAt >= GROWTH_BASELINE_ROLL_INTERVAL_MS) {
      await store.set({ playerId: entry.id, incomePerMinute: entry.incomePerMinute, manpowerCap: entry.manpowerCap, recordedAt: now });
    }
  }
  return deltas;
};

const GOLD_PER_MINUTE_TO_PER_DAY = 24 * 60;

const growthStory = (event: Omit<DailyStoryEvent, "participantIds" | "dashboardText">, playerId: string): DailyStoryEvent =>
  story(event, [playerId]);

export const buildEconomyBoom = (growth: PlayerGrowthDelta[]): DailyStoryEvent | undefined => {
  if (growth.length === 0) return undefined;
  const top = [...growth].sort((a, b) => b.incomePerMinuteDelta - a.incomePerMinuteDelta)[0];
  if (!top || top.incomePerMinuteDelta <= 0) return undefined;
  const perDay = Math.round(top.incomePerMinuteDelta * GOLD_PER_MINUTE_TO_PER_DAY * 10) / 10;
  return growthStory({
    type: "ECONOMY_BOOM",
    headline: "Economy Boom",
    text: `${top.playerName}'s treasury is swelling — coin income is up ${formatCount(perDay)} a day since yesterday.`,
    significance: normalizeSignificance(perDay, SIGNIFICANCE_SCALE.goldPerDay),
    players: [top.playerName]
  }, top.playerId);
};

// A bigger manpower cap alone is not news: it rises with every town and
// tile an empire grows into, so the biggest raw gain was usually just the
// biggest empire, and "raising an army" claimed a choice the data never
// showed (owner, 2026-12-14). The story is a realm whose manpower outgrew
// its coin income -- an empire choosing soldiers over treasure. Ranked by
// that tilt in percentage points; a small absolute gain never qualifies, so
// a tiny realm's +40% on a cap of 200 doesn't win. Falling income counts as
// flat in the tilt, and a realm whose income fell hard is skipped: that is a
// treasury collapsing (towns or trade lost), not a choice of soldiers.
const MIN_MANPOWER_CAP_GAIN = 200;
const MIN_TILT_OVER_INCOME = 0.15;
const MAX_INCOME_FALL = -0.1;

/** Growth as a fraction of the baseline, or undefined when there was no baseline to grow from. */
const growthShare = (current: number, delta: number): number | undefined => {
  const baseline = current - delta;
  return baseline > 0 ? delta / baseline : undefined;
};

const percent = (share: number): string => `${formatCount(Math.round(Math.abs(share) * 100))}%`;

const incomeClause = (share: number): string => {
  if (Math.round(share * 100) === 0) return "coin income held flat";
  return share > 0 ? `coin income rose only ${percent(share)}` : `coin income fell ${percent(share)}`;
};

export const buildManpowerSurge = (growth: PlayerGrowthDelta[]): DailyStoryEvent | undefined => {
  const candidates = growth.flatMap((entry) => {
    if (entry.manpowerCapDelta < MIN_MANPOWER_CAP_GAIN) return [];
    const manpowerShare = growthShare(entry.manpowerCap, entry.manpowerCapDelta);
    const incomeShare = growthShare(entry.incomePerMinute, entry.incomePerMinuteDelta);
    if (manpowerShare === undefined || incomeShare === undefined || incomeShare < MAX_INCOME_FALL) return [];
    const tilt = manpowerShare - Math.max(0, incomeShare);
    return tilt >= MIN_TILT_OVER_INCOME ? [{ entry, manpowerShare, incomeShare, tilt }] : [];
  });
  const top = candidates.sort((a, b) => b.tilt - a.tilt)[0];
  if (!top) return undefined;
  const gained = Math.round(top.entry.manpowerCapDelta);
  return growthStory({
    type: "MANPOWER_SURGE",
    headline: "Manpower Surge",
    text:
      `${top.entry.playerName} is putting manpower before coin — their manpower cap is up ${percent(top.manpowerShare)} ` +
      `(+${formatCount(gained)}) since yesterday, while ${incomeClause(top.incomeShare)}.`,
    significance: normalizeSignificance(gained, SIGNIFICANCE_SCALE.manpowerCapDelta),
    players: [top.entry.playerName]
  }, top.entry.playerId);
};
