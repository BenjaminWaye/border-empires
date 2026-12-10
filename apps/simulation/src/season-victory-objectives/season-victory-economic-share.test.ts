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

  // Review of #3253: the share rule alone let a lone earner win with no rival at all.
  it("never awards a lone earner, however much it makes", () => {
    const objective = buildEconomicHegemonyObjective([
      { id: "a", name: "A", tiles: 1, incomePerMinute: 50, techs: 0, score: 0, rank: 1 },
      { id: "b", name: "B", tiles: 1, incomePerMinute: 0, techs: 0, score: 0, rank: 2 }
    ]);
    expect(objective.conditionMet).toBe(false);
    expect(objective.progress).toBeLessThan(1);
  });

  // Review of #3253: at the Concession's 45%, a tie for top income in a two-House world met the share.
  it("never awards a tie for top income, even below the Concession's share", () => {
    const tied: LeaderboardFixture = [
      { id: "a", name: "A", tiles: 1, incomePerMinute: 50, techs: 0, score: 0, rank: 1 },
      { id: "b", name: "B", tiles: 1, incomePerMinute: 50, techs: 0, score: 0, rank: 2 }
    ];
    const objective = buildEconomicHegemonyObjective(tied, (id) => (id === "a" ? ["afc-exchequer-5"] : []));
    expect(objective.conditionMet).toBe(false);
    expect(objective.progress).toBeLessThan(1);
  });

  // Review of #3253: a runner-up whose Concession lowers its own share read 1.0, which the AI takes as a win.
  it("keeps a Concession-holding runner-up below the win line and behind its lead", () => {
    const worldTiles: WorldTileFixture[] = [] as WorldTileFixture[];
    const leaderboardOverall: LeaderboardFixture = [
      { id: "leader", name: "Leader", tiles: 1, incomePerMinute: 50, techs: 0, score: 0, rank: 1 },
      { id: "second", name: "Second", tiles: 1, incomePerMinute: 45, techs: 0, score: 0, rank: 2 },
      { id: "third", name: "Third", tiles: 1, incomePerMinute: 5, techs: 0, score: 0, rank: 3 }
    ];
    const players = [
      { id: "leader", allies: [] },
      { id: "second", allies: [], domainIds: ["afc-exchequer-5"] },
      { id: "third", allies: [] }
    ] as unknown as PlayersFixture;
    const { objectives, selfProgressByPlayerId } = computeSeasonVictory(worldTiles, leaderboardOverall, players);
    const economic = objectives.find((objective) => objective.id === "ECONOMIC_HEGEMONY");
    const second = selfProgressByPlayerId.get("second")?.get("ECONOMIC_HEGEMONY") ?? 1;
    // 45% share meets its own 45%, but it earns 45/50 of the leader's income.
    expect(second).toBeCloseTo(0.9, 5);
    expect(economic?.contenders?.[0]?.progress).toBeCloseTo(0.9, 5);
    expect(second).toBeLessThan(1);
  });

  // Review of #3253: a rounded "55%" sat beside "Need 55%" while the leader held 54.6%.
  it("rounds the share label down so it never reads as met while short", () => {
    const objective = buildEconomicHegemonyObjective([
      { id: "a", name: "A", tiles: 1, incomePerMinute: 546, techs: 0, score: 0, rank: 1 },
      { id: "b", name: "B", tiles: 1, incomePerMinute: 454, techs: 0, score: 0, rank: 2 }
    ]);
    expect(objective.conditionMet).toBe(false);
    expect(objective.progressLabel.startsWith("54% of world income")).toBe(true);
  });
});
