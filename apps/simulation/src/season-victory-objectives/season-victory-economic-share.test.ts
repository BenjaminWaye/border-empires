import { describe, expect, it } from "vitest";

import { buildEconomicHegemonyObjective, computeSeasonVictory } from "./season-victory-objectives.js";

type WorldTileFixture = Parameters<typeof computeSeasonVictory>[0][number];
type LeaderboardFixture = Parameters<typeof computeSeasonVictory>[1];
type PlayersFixture = Parameters<typeof computeSeasonVictory>[2];

// Economic Ascendancy: hold 55% of every competitive player's gross coin income
// (and clear the 1000 coin/day floor) — docs/game-mechanics.md §Season victory.
describe("Economic Ascendancy world-income share", () => {
  it("judges the share against every competitive player's income, not just the runner-up's", () => {
    // 60% of the world's coin income wins even though no rival is far behind any one other;
    // a big lead over the runner-up alone does not, when many smaller rivals add up.
    const winning: LeaderboardFixture = [
      { id: "a", name: "A", tiles: 1, incomePerMinute: 6, techs: 0, score: 0, rank: 1 },
      { id: "b", name: "B", tiles: 1, incomePerMinute: 2, techs: 0, score: 0, rank: 2 },
      { id: "c", name: "C", tiles: 1, incomePerMinute: 2, techs: 0, score: 0, rank: 3 }
    ];
    expect(buildEconomicHegemonyObjective(winning).conditionMet).toBe(true);
    const crowded: LeaderboardFixture = [
      { id: "a", name: "A", tiles: 1, incomePerMinute: 6, techs: 0, score: 0, rank: 1 },
      ...["b", "c", "d", "e", "f", "g"].map((id, index) => ({ id, name: id, tiles: 1, incomePerMinute: 1, techs: 0, score: 0, rank: index + 2 }))
    ];
    const objective = buildEconomicHegemonyObjective(crowded);
    expect(objective.conditionMet).toBe(false);
    expect(objective.progressLabel).toBe("50% of world income (8640.0 of 17280.0 gross coin/day)");
  });

  it("does not award ECONOMIC_HEGEMONY below the income floor even at 100% share", () => {
    const leaderboardOverall: LeaderboardFixture = [
      { id: "player-1", name: "Leader", tiles: 1, incomePerMinute: 500 / 1440, techs: 0, score: 0, rank: 1 }
    ];
    const objective = buildEconomicHegemonyObjective(leaderboardOverall);
    expect(objective.conditionMet).toBe(false);
    expect(objective.progress).toBeCloseTo(0.5, 5);
  });

  it("never puts a runner-up's ECONOMIC_HEGEMONY self-progress above the leader's", () => {
    const worldTiles: WorldTileFixture[] = [] as WorldTileFixture[];
    const leaderboardOverall: LeaderboardFixture = [
      { id: "player-1", name: "Leader", tiles: 1, incomePerMinute: 64.5, techs: 0, score: 0, rank: 1 },
      { id: "player-2", name: "Runner Up", tiles: 1, incomePerMinute: 60, techs: 0, score: 0, rank: 2 }
    ];
    const players: PlayersFixture = [{ id: "player-1", allies: [] }, { id: "player-2", allies: [] }] as PlayersFixture;
    const { objectives, selfProgressByPlayerId } = computeSeasonVictory(worldTiles, leaderboardOverall, players);
    const leaderProgress = objectives.find((objective) => objective.id === "ECONOMIC_HEGEMONY")?.progress ?? 0;
    const runnerUpProgress = selfProgressByPlayerId.get("player-2")?.get("ECONOMIC_HEGEMONY") ?? 0;
    expect(runnerUpProgress).toBeCloseTo(60 / 124.5 / 0.55, 5);
    expect(runnerUpProgress).toBeLessThan(leaderProgress);
  });

  it("sends runners-up on the leader's scale, below the leader", () => {
    const leaderboardOverall: LeaderboardFixture = [
      { id: "a", name: "A", tiles: 1, incomePerMinute: 64.5, techs: 0, score: 0, rank: 1 },
      { id: "b", name: "B", tiles: 1, incomePerMinute: 60, techs: 0, score: 0, rank: 2 }
    ];
    const objective = buildEconomicHegemonyObjective(leaderboardOverall);
    const runnerUp = objective.contenders?.[0];
    expect(runnerUp?.playerId).toBe("b");
    expect(runnerUp?.progress).toBeCloseTo(60 / 124.5 / 0.55, 5);
    expect(runnerUp!.progress).toBeLessThan(objective.progress ?? 0);
  });
});
