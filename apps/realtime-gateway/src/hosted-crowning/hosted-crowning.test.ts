import type { CurrentSeasonSummary } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";

import { readHostedCrowning } from "./hosted-crowning.js";

const summary = (overrides: Partial<CurrentSeasonSummary>): CurrentSeasonSummary => ({
  seasonId: "season-1", seasonSequence: 1, status: "ended", endedAt: 2_000,
  seasonWinner: { playerId: "p-1", playerName: "House Vael", crownedAt: 1_900, objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  seasonGalaxyTiers: [
    { playerId: "p-2", playerName: "House Orr", tier: "OUTPOST", specialization: "TRADE" },
    { playerId: "ai-4", playerName: "Ashen Reach", tier: "STIPEND", influence: 12 }
  ],
  ...overrides
} as CurrentSeasonSummary);

const uids: Record<string, string> = { "p-1": "uid-1", "p-2": "uid-2" };
const read = (current: CurrentSeasonSummary) =>
  readHostedCrowning({ sectorId: "s-open", getCurrentSeasonSummary: async () => current, authUidForPlayer: async (playerId) => uids[playerId] });

describe("hosted sector crowning", () => {
  it("names the winner and every Outpost and Stipend by account, AI Houses by their id", async () => {
    expect(await read(summary({}))).toEqual({
      sectorId: "s-open", seasonId: "season-1", crownedAt: 1_900, endedAt: 2_000,
      winner: { authUid: "uid-1", playerId: "p-1", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
      galaxyTiers: [
        { authUid: "uid-2", playerId: "p-2", playerName: "House Orr", tier: "OUTPOST", specialization: "TRADE" },
        { playerId: "ai-4", playerName: "Ashen Reach", tier: "STIPEND", influence: 12 }
      ]
    });
  });

  it("has nothing to credit before the contest ends with a winner", async () => {
    expect(await read(summary({ status: "active" }))).toBeUndefined();
    expect(await read(summary({ seasonWinner: undefined }))).toBeUndefined();
  });
});
