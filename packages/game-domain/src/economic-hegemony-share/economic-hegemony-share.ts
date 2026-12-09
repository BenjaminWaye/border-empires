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

/**
 * 0..1 progress toward Economic Ascendancy for any player, leader or not: the smaller of
 * "income / minimum income" and "share / required share". Both must clear to win, so
 * clearing one alone is not real progress.
 */
export const economicHegemonyProgress = (
  incomePerMinute: number,
  totalIncomePerMinute: number,
  requiredShare: number
): number => {
  const income = positiveIncome(incomePerMinute);
  const incomeFraction = SEASON_VICTORY_ECONOMY_MIN_INCOME > 0 ? income / SEASON_VICTORY_ECONOMY_MIN_INCOME : 1;
  const shareFraction = requiredShare > 0 ? economicIncomeShare(income, totalIncomePerMinute) / requiredShare : 1;
  return clamp01(Math.min(incomeFraction, shareFraction));
};

export const economicHegemonyShareLabel = (incomePerMinute: number, totalIncomePerMinute: number): string =>
  `${formatVictoryShare(economicIncomeShare(incomePerMinute, totalIncomePerMinute))} of world income (${(positiveIncome(incomePerMinute) * 1440).toFixed(1)} of ${(totalIncomePerMinute * 1440).toFixed(1)} gross coin/day)`;

export const economicHegemonyThresholdLabel = (requiredShare: number): string =>
  `Need ${formatVictoryShare(requiredShare)} of world gross coin income and at least ${Math.round(SEASON_VICTORY_ECONOMY_MIN_INCOME * 1440)} gross coin/day`;

export const economicHegemonyStanding = (
  entries: readonly EconomicIncomeEntry[],
  requiredShareFor: (playerId: string | undefined) => number
): EconomicHegemonyStanding => {
  const ranked = entries.slice().sort((a, b) => (b.incomePerMinute - a.incomePerMinute) || a.id.localeCompare(b.id));
  const leader = ranked[0];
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
    conditionMet: Boolean(
      leader &&
        leaderIncomePerMinute >= SEASON_VICTORY_ECONOMY_MIN_INCOME &&
        leaderShare >= requiredShare
    ),
    progress: economicHegemonyProgress(leaderIncomePerMinute, totalIncomePerMinute, requiredShare),
    ranked
  };
  if (leader) standing.leaderPlayerId = leader.id;
  return standing;
};
