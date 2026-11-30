import { describe, expect, it, vi } from "vitest";

import { alliancesAiShouldLeave, allianceBloc, dominanceSizingFor, fealtyRealmSizes } from "./ai-alliance-bloc.js";
import { createAiAllianceReview, AI_ALLIANCE_REVIEW_INTERVAL_MS } from "./ai-alliance-review.js";
import { weighFealtySurvival } from "./ai-fealty-survival.js";

const graph = (edges: Array<[string, string]>) => (playerId: string): string[] =>
  edges.flatMap(([a, b]) => (a === playerId ? [b] : b === playerId ? [a] : []));
const sizes = (tiles: Record<string, number>) => (playerId: string): number => tiles[playerId] ?? 0;
const dominance = (landTileCount: number, tiles: Record<string, number>) => ({ landTileCount, dominanceTilesOf: sizes(tiles) });
const leaderboard = (tiles: Record<string, number>) => Object.entries(tiles).map(([id, count]) => ({ id, tiles: count }));

describe("realms", () => {
  it("follows oaths transitively", () => {
    expect([...allianceBloc("a", graph([["a", "b"], ["b", "c"], ["d", "e"]]))].sort()).toEqual(["a", "b", "c"]);
  });

  it("only sizes realms when the summary carries both Dominance numbers", () => {
    expect(dominanceSizingFor(undefined)).toBeUndefined();
    expect(dominanceSizingFor({ landTileCount: 1_000 })).toBeUndefined();
    expect(dominanceSizingFor({ dominanceTilesByPlayerId: { ai: 1 } })).toBeUndefined();
    expect(dominanceSizingFor({ landTileCount: 0, dominanceTilesByPlayerId: { ai: 1 } })).toBeUndefined();
    const sizing = dominanceSizingFor({ landTileCount: 1_000, dominanceTilesByPlayerId: { ai: 7 } });
    expect([sizing?.landTileCount, sizing?.dominanceTilesOf("ai"), sizing?.dominanceTilesOf("nobody")]).toEqual([1_000, 7, 0]);
  });

  it("sizes both realms an oath would join, and whether the AI borders the requester's", () => {
    const tiles = { ai: 120, human: 300, vassal: 150, other: 400 };
    const alliesOf = graph([["human", "vassal"]]);
    const bordered: string[][] = [];
    const realm = fealtyRealmSizes({
      aiPlayerId: "ai", requesterId: "human", alliesOf, tiles: leaderboard(tiles), dominance: dominance(1_000, tiles),
      bordersAny: (members) => { bordered.push([...members].sort()); return members.has("vassal"); }
    });
    expect(realm).toEqual({ mergedShare: 0.57, aiRealmTiles: 120, requesterRealmTiles: 450, aiRank: 4, rankedCount: 4, bordersRealm: true });
    expect(bordered).toEqual([["human", "vassal"]]);
    // No Dominance numbers, or no size for the AI: it can't weigh the oath.
    const base = { aiPlayerId: "ai", requesterId: "human", alliesOf, bordersAny: () => true };
    expect(fealtyRealmSizes({ ...base, tiles: leaderboard(tiles), dominance: undefined })).toBeUndefined();
    expect(fealtyRealmSizes({ ...base, tiles: leaderboard({ human: 300 }), dominance: dominance(1_000, tiles) })).toBeUndefined();
  });

  it("re-weighs only the oaths the AI swore, and leaves when ambition outweighs what it fears", () => {
    // A contender near Dominance: 300 against its liege's 350, 65% of the land.
    const contender = { ai: 300, liege: 350, c: 100, d: 50 };
    const swornTo = graph([["ai", "liege"]]);
    expect(alliancesAiShouldLeave("ai", swornTo, (id) => id === "liege", leaderboard(contender), dominance(1_000, contender)))
      .toEqual([{ allyId: "liege", verdict: expect.objectContaining({ swear: false, refusal: "CONTENDER" }) }]);
    // The same bond with the AI as liege: its realm is its own to win.
    expect(alliancesAiShouldLeave("ai", swornTo, () => false, leaderboard(contender), dominance(1_000, contender))).toEqual([]);
    // No Dominance numbers: never leaves on a guess.
    expect(alliancesAiShouldLeave("ai", swornTo, (id) => id === "liege", leaderboard(contender), undefined)).toEqual([]);
  });

  it("stays sworn to a far larger realm, with one point of hysteresis", () => {
    // 47% of the land: cost 1. Assumed border (1) + realm 2x its land (1) against cost 1: stays.
    const small = { ai: 90, liege: 380, c: 300, d: 200, e: 100 };
    expect(alliancesAiShouldLeave("ai", graph([["ai", "liege"]]), (id) => id === "liege", leaderboard(small), dominance(1_000, small))).toEqual([]);
    // 60%, a realm under 2x its land, bottom half: cost 2 against assumed border + strength (2): stays.
    const middling = { ai: 250, liege: 350, c: 400, d: 300, e: 280 };
    expect(alliancesAiShouldLeave("ai", graph([["ai", "liege"]]), (id) => id === "liege", leaderboard(middling), dominance(1_000, middling))).toEqual([]);
    // 68%: cost 3 against 2 + 1 hysteresis: it won't hand over the crown.
    const crowning = { ai: 250, liege: 430, c: 300, d: 280, e: 260 };
    expect(alliancesAiShouldLeave("ai", graph([["ai", "liege"]]), (id) => id === "liege", leaderboard(crowning), dominance(1_000, crowning)))
      .toEqual([{ allyId: "liege", verdict: expect.objectContaining({ refusal: "CROWN" }) }]);
  });

  // Regression (review 2026-11-30): the review dropped the strength point a surrender counted, so the AI
  // swore to the victor past 66% and gave notice at the next review.
  it("keeps an oath it swore in surrender past the Dominance line", () => {
    const tiles = { ai: 90, liege: 600, c: 50, d: 40 };
    const sizes = fealtyRealmSizes({ aiPlayerId: "ai", requesterId: "liege", alliesOf: graph([]), tiles: leaderboard(tiles),
      dominance: dominance(1_000, tiles), bordersAny: () => true });
    expect(sizes && weighFealtySurvival({ sizes, aiToRequesterStrength: 0.5, aiLosingWar: true })).toMatchObject({ swear: true, cost: 3 });
    expect(alliancesAiShouldLeave("ai", graph([["ai", "liege"]]), (id) => id === "liege", leaderboard(tiles), dominance(1_000, tiles))).toEqual([]);
  });
});

describe("createAiAllianceReview", () => {
  const setup = (tiles: Record<string, number>, pending: string[] = [], landTileCount: number | undefined = 1_000, ais = ["ai-1"]) => {
    const clock = { now: 0 };
    const breakAlliance = vi.fn().mockReturnValue({ ok: true, payloadsByPlayerId: new Map() });
    const events: Array<Record<string, unknown> | undefined> = [];
    const fetchLeaderboard = vi.fn(async () => ({
      tiles: leaderboard(tiles),
      ...(landTileCount !== undefined ? { landTileCount, dominanceTilesByPlayerId: tiles } : {})
    }));
    const review = createAiAllianceReview({
      seededAiPlayerIds: new Set(ais),
      hasLiveSocket: () => false,
      alliesOf: graph(ais.map((id): [string, string] => [id, "human"])),
      isLiegeOf: (playerId, allyId) => playerId !== "human" && allyId === "human",
      pendingBreaksOf: () => pending,
      fetchLeaderboard,
      playerName: (id) => (id === "ai-1" ? "Milo" : "Beejac"),
      breakAlliance,
      fanoutPlayerPayloads: () => undefined,
      recordGatewayEvent: (_level, _event, payload) => { events.push(payload); },
      now: () => clock.now
    });
    return { review, breakAlliance, clock, fetchLeaderboard, events };
  };
  // ai-1 is a contender (300 against 350) in a realm at 65% of the land.
  const contender = { "ai-1": 300, human: 350, c: 100 };

  it("reads the leaderboard once per run, however many AIs it checks", async () => {
    const { review, breakAlliance, fetchLeaderboard } = setup({ "ai-1": 400, "ai-2": 400, human: 100 }, [], 1_500, ["ai-1", "ai-2"]);
    await review();
    expect(fetchLeaderboard).toHaveBeenCalledTimes(1);
    expect(breakAlliance).toHaveBeenCalledTimes(2);
  });

  it("doesn't leave on a guess when the leaderboard has no size for the AI", async () => {
    for (const tiles of [{}, { human: 120 }]) {
      const { review, breakAlliance } = setup(tiles);
      await review();
      expect(breakAlliance).not.toHaveBeenCalled();
    }
  });

  // Regression (owner 2026-11-30): the notice said "no longer the largest House", a rule that no longer exists.
  it("gives its liege notice with the real reason, and logs the weighing", async () => {
    const { review, breakAlliance, events } = setup(contender);
    await review();
    expect(breakAlliance).toHaveBeenCalledWith("ai-1", "human", {
      human: "Milo started a 24h notice to break its oath of fealty with you: your realm nears Diplomatic Dominance and Milo still means to win this Contest itself.",
      "ai-1": "You started a 24h notice to break your oath of fealty with Beejac."
    });
    expect(events[0]).toMatchObject({ reason: "CONTENDER", cost: 2, ambition: 2, threat: 2, placement: 0 });
  });

  it("stays in a realm far from Dominance size", async () => {
    const small = setup(contender, [], 10_000);
    await small.review();
    expect(small.breakAlliance).not.toHaveBeenCalled();
  });

  it("skips lieges already given notice, and runs at most every few minutes", async () => {
    const noticed = setup(contender, ["human"]);
    await noticed.review();
    expect(noticed.breakAlliance).not.toHaveBeenCalled();

    const throttled = setup(contender);
    await throttled.review();
    throttled.clock.now += AI_ALLIANCE_REVIEW_INTERVAL_MS - 1;
    await throttled.review();
    expect(throttled.breakAlliance).toHaveBeenCalledTimes(1);
  });
});
