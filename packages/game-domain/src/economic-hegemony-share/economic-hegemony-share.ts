// Economic Ascendancy (ECONOMIC_HEGEMONY): hold a share of all the world's gross coin income.
// One rule for every place that judges it (the simulation's season-victory pass and live broadcast,
// and the gateway's init payload), so their verdicts and labels cannot drift apart.
import { formatVictoryShare } from "../victory-pressure-utils.js";
import { SEASON_VICTORY_ECONOMY_MIN_INCOME } from "../server-game-constants/server-game-constants.js";

export type EconomicIncomeEntry = { id: string; name: string; incomePerMinute: number };

export type EconomicHegemonyStanding = {
  leaderPlayerId?: string;
  leaderName: string;
  leaderIncomePerMinute: number;
  /** Sum of every competitive player's gross income per minute (never negative). */
  totalIncomePerMinute: number;
  /** Leader's fraction of totalIncomePerMinute, 0..1. */
  leaderShare: number;
  /** Share the leader needs (Metropolitan Concession may lower it for its holder). */
  requiredShare: number;
  conditionMet: boolean;
  /** 0..1: the harder of the income floor and the share requirement. */
  progress: number;
  /** Ranked by income, best first (ties by id). */
  ranked: EconomicIncomeEntry[];
};

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0);

const positiveIncome = (incomePerMinute: number): number =>
  Number.isFinite(incomePerMinute) && incomePerMinute > 0 ? incomePerMinute : 0;

export const totalEconomicIncomePerMinute = (entries: readonly EconomicIncomeEntry[]): number =>
  entries.reduce((sum, entry) => sum + positiveIncome(entry.incomePerMinute), 0);

/** A player's share of world gross coin income, 0..1 (0 when nobody earns). */
export const economicIncomeShare = (incomePerMinute: number, totalIncomePerMinute: number): number =>
  totalIncomePerMinute > 0 ? clamp01(positiveIncome(incomePerMinute) / totalIncomePerMinute) : 0;

/** Progress stops short of 1 until the condition is actually met, so nothing reads a near-miss as a win. */
export const ECONOMIC_HEGEMONY_UNMET_PROGRESS_CAP = 0.99;

/**
 * Whether a player meets Economic Ascendancy: the income floor, the required share, and a strict
 * lead over the best-earning rival, who must earn something (a lone earner or a tie never wins).
 */
export const economicHegemonyConditionMet = (
  incomePerMinute: number,
  totalIncomePerMinute: number,
  requiredShare: number,
  topRivalIncomePerMinute: number
): boolean => {
  const income = positiveIncome(incomePerMinute);
  const rival = positiveIncome(topRivalIncomePerMinute);
  return (
    income >= SEASON_VICTORY_ECONOMY_MIN_INCOME &&
    rival > 0 &&
    income > rival &&
    economicIncomeShare(income, totalIncomePerMinute) >= requiredShare
  );
};

/**
 * 0..1 progress toward Economic Ascendancy for any player, leader or not: the smallest of
 * "income / minimum income", "share / required share" and "income / best rival's income".
 * Every one must clear to win, so clearing one alone is not real progress. A runner-up is
 * therefore never placed at the win line just because a perk lowered its own share, and
 * progress only reaches 1 when the condition is met.
 */
export const economicHegemonyProgress = (
  incomePerMinute: number,
  totalIncomePerMinute: number,
  requiredShare: number,
  topRivalIncomePerMinute: number
): number => {
  const income = positiveIncome(incomePerMinute);
  const rival = positiveIncome(topRivalIncomePerMinute);
  const incomeFraction = SEASON_VICTORY_ECONOMY_MIN_INCOME > 0 ? income / SEASON_VICTORY_ECONOMY_MIN_INCOME : 1;
  const shareFraction = requiredShare > 0 ? economicIncomeShare(income, totalIncomePerMinute) / requiredShare : 1;
  const leadFraction = rival > 0 ? income / rival : 1;
  const progress = clamp01(Math.min(incomeFraction, shareFraction, leadFraction));
  return economicHegemonyConditionMet(income, totalIncomePerMinute, requiredShare, rival)
    ? progress
    : Math.min(progress, ECONOMIC_HEGEMONY_UNMET_PROGRESS_CAP);
};

/** Whole percent, rounded down so 54.6% never reads as the 55% it falls short of. */
const flooredSharePercent = (share: number): string => `${Math.floor(share * 100 + 1e-9)}%`;

export const economicHegemonyShareLabel = (incomePerMinute: number, totalIncomePerMinute: number): string =>
  `${flooredSharePercent(economicIncomeShare(incomePerMinute, totalIncomePerMinute))} of world income (${(positiveIncome(incomePerMinute) * 1440).toFixed(1)} of ${(totalIncomePerMinute * 1440).toFixed(1)} gross coin/day)`;

export const economicHegemonyThresholdLabel = (requiredShare: number): string =>
  `Need ${formatVictoryShare(requiredShare)} of world gross coin income and at least ${Math.round(SEASON_VICTORY_ECONOMY_MIN_INCOME * 1440)} gross coin/day`;

export const economicHegemonyStanding = (
  entries: readonly EconomicIncomeEntry[],
  requiredShareFor: (playerId: string | undefined) => number
): EconomicHegemonyStanding => {
  // Sort on sanitised income: a NaN in the comparator leaves the order undefined.
  const ranked = entries
    .slice()
    .sort((a, b) => (positiveIncome(b.incomePerMinute) - positiveIncome(a.incomePerMinute)) || a.id.localeCompare(b.id));
  const leader = ranked[0];
  const runnerUpIncomePerMinute = positiveIncome(ranked[1]?.incomePerMinute ?? 0);
  const totalIncomePerMinute = totalEconomicIncomePerMinute(ranked);
  const leaderIncomePerMinute = positiveIncome(leader?.incomePerMinute ?? 0);
  const requiredShare = requiredShareFor(leader?.id);
  const leaderShare = economicIncomeShare(leaderIncomePerMinute, totalIncomePerMinute);
  const standing: EconomicHegemonyStanding = {
    leaderName: leader?.name ?? "No leader",
    leaderIncomePerMinute,
    totalIncomePerMinute,
    leaderShare,
    requiredShare,
    conditionMet: Boolean(leader) && economicHegemonyConditionMet(leaderIncomePerMinute, totalIncomePerMinute, requiredShare, runnerUpIncomePerMinute),
    progress: economicHegemonyProgress(leaderIncomePerMinute, totalIncomePerMinute, requiredShare, runnerUpIncomePerMinute),
    ranked
  };
  if (leader) standing.leaderPlayerId = leader.id;
  return standing;
};
