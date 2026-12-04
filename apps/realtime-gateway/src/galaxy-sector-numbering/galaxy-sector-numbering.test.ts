import type { SeasonArchiveRow } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";

import { buildSectorLabelIndex, type SectorIndexArchive } from "./galaxy-sector-numbering.js";

const archive = (overrides: Partial<SeasonArchiveRow>): SeasonArchiveRow => ({
  seasonId: "season-default",
  seasonSequence: 1,
  endedAt: 1_000,
  updatedAt: 1_000,
  mostTerritory: [],
  mostPoints: [],
  longestSurvivalMs: [],
  replayEvents: [],
  ...overrides
});

// What galaxy-holdings.ts passes: a hosted row's credit time is its updatedAt.
const indexed = (row: SeasonArchiveRow): SectorIndexArchive => ({
  seasonId: row.seasonId,
  seasonSequence: row.seasonSequence,
  winner: row.winner,
  ...(row.seasonId.startsWith("hosted-") ? { creditedAt: row.updatedAt } : {})
});

const winner = { playerId: "player-1", playerName: "Player One", objectiveId: "DIPLOMATIC_DOMINANCE", objectiveName: "Diplomatic Dominance", crownedAt: 1 };

describe("buildSectorLabelIndex", () => {
  it("labels a single Frontier win as Sector 1", () => {
    const index = buildSectorLabelIndex([archive({ seasonId: "season-1", seasonSequence: 1, winner })]);
    expect(index.get("season-1")).toEqual({ sectorNumber: 1, campaign: { kind: "FRONTIER" } });
  });

  // Open hosted sectors (docs/sector-map-plan.md §8): credited with the last ended public contest's sequence.
  it("ranks a hosted Sector after the public contest it followed, so no number given earlier moves", () => {
    const before = buildSectorLabelIndex([archive({ seasonId: "season-1", seasonSequence: 1, winner }), archive({ seasonId: "hosted-s-a", seasonSequence: 1, updatedAt: 50, winner: { ...winner, crownedAt: 5 } })].map(indexed));
    expect(before.get("season-1")?.sectorNumber).toBe(1);
    expect(before.get("hosted-s-a")?.sectorNumber).toBe(2);
    // Public contest 2 is crowned later: it takes the next number, and the hosted one keeps its own.
    const after = buildSectorLabelIndex([
      archive({ seasonId: "season-1", seasonSequence: 1, winner }),
      archive({ seasonId: "season-2", seasonSequence: 2, winner: { ...winner, crownedAt: 9 } }),
      archive({ seasonId: "hosted-s-b", seasonSequence: 1, updatedAt: 70, winner: { ...winner, crownedAt: 7 } }),
      archive({ seasonId: "hosted-s-a", seasonSequence: 1, updatedAt: 50, winner: { ...winner, crownedAt: 5 } })
    ].map(indexed));
    expect([after.get("season-1"), after.get("hosted-s-a"), after.get("hosted-s-b"), after.get("season-2")].map((label) => label?.sectorNumber)).toEqual([1, 2, 3, 4]);
  });

  it("numbers hosted Sectors after one contest in the order their credits arrived, not by when they were crowned", () => {
    // s-late was crowned first but its credit arrived second (the gateway was down): it must not take s-early's number.
    const early = archive({ seasonId: "hosted-s-early", seasonSequence: 1, updatedAt: 100, winner: { ...winner, crownedAt: 90 } });
    const late = archive({ seasonId: "hosted-s-late", seasonSequence: 1, updatedAt: 200, winner: { ...winner, crownedAt: 10 } });
    const shown = buildSectorLabelIndex([archive({ seasonId: "season-1", seasonSequence: 1, winner }), early].map(indexed));
    expect(shown.get("hosted-s-early")?.sectorNumber).toBe(2);
    for (const order of [[early, late], [late, early]]) {
      const index = buildSectorLabelIndex([archive({ seasonId: "season-1", seasonSequence: 1, winner }), ...order].map(indexed));
      expect(index.get("hosted-s-early")?.sectorNumber).toBe(2);
      expect(index.get("hosted-s-late")?.sectorNumber).toBe(3);
    }
  });

  it("labels a Defense Campaign as the 1st Contestation of its target's Sector", () => {
    const archives = [
      archive({ seasonId: "season-1", seasonSequence: 1, winner }),
      archive({ seasonId: "season-dc-1", seasonSequence: 5, winner, defenseCampaignTargetSeasonId: "season-1" })
    ];
    const index = buildSectorLabelIndex(archives);
    expect(index.get("season-1")).toEqual({ sectorNumber: 1, campaign: { kind: "FRONTIER" } });
    expect(index.get("season-dc-1")).toEqual({ sectorNumber: 1, campaign: { kind: "CONTESTATION", ordinal: 1 } });
  });

  it("orders multiple contestations of the same sector by seasonSequence, not insertion order", () => {
    const archives = [
      archive({ seasonId: "season-dc-2", seasonSequence: 9, winner, defenseCampaignTargetSeasonId: "season-1" }),
      archive({ seasonId: "season-1", seasonSequence: 1, winner }),
      archive({ seasonId: "season-dc-1", seasonSequence: 5, winner, defenseCampaignTargetSeasonId: "season-1" })
    ];
    const index = buildSectorLabelIndex(archives);
    expect(index.get("season-dc-1")).toEqual({ sectorNumber: 1, campaign: { kind: "CONTESTATION", ordinal: 1 } });
    expect(index.get("season-dc-2")).toEqual({ sectorNumber: 1, campaign: { kind: "CONTESTATION", ordinal: 2 } });
  });

  it("numbers independent sectors gaplessly by Frontier seasonSequence, ignoring intervening Defense Campaign seasons", () => {
    const archives = [
      archive({ seasonId: "season-1", seasonSequence: 1, winner }),
      archive({ seasonId: "season-dc-1", seasonSequence: 2, winner, defenseCampaignTargetSeasonId: "season-1" }),
      archive({ seasonId: "season-3", seasonSequence: 3, winner })
    ];
    const index = buildSectorLabelIndex(archives);
    expect(index.get("season-1")?.sectorNumber).toBe(1);
    expect(index.get("season-3")?.sectorNumber).toBe(2);
  });

  it("omits a Defense Campaign whose target isn't a recorded Frontier win, without throwing", () => {
    const archives = [archive({ seasonId: "season-dc-orphan", seasonSequence: 1, winner, defenseCampaignTargetSeasonId: "season-unknown" })];
    expect(() => buildSectorLabelIndex(archives)).not.toThrow();
    expect(buildSectorLabelIndex(archives).get("season-dc-orphan")).toBeUndefined();
  });

  it("omits an unwon season entirely", () => {
    const index = buildSectorLabelIndex([archive({ seasonId: "season-unwon", seasonSequence: 1 })]);
    expect(index.has("season-unwon")).toBe(false);
  });
});
