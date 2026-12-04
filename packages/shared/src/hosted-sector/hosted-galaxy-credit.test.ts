import { describe, expect, it } from "vitest";

import { hostedGalaxySeasonId, isHostedGalaxySeasonId, parseHostedGalaxyCrowning } from "./hosted-galaxy-credit.js";

const CROWNING = {
  sectorId: "s-abc",
  seasonId: "season-1",
  crownedAt: 1_000,
  endedAt: 1_000,
  winner: { authUid: "uid-1", playerId: "p-1", playerName: "House Vael", objectiveId: "TOWN_CONTROL", objectiveName: "Town Control" },
  galaxyTiers: [
    { authUid: "uid-2", playerId: "p-2", playerName: "House Orr", tier: "OUTPOST", specialization: "TRADE" },
    { playerId: "ai-3", playerName: "Ashen Reach", tier: "STIPEND", influence: 40 }
  ]
};

describe("hosted galaxy crowning", () => {
  it("reads a well-formed crowning, AI Houses without an account included", () => {
    expect(parseHostedGalaxyCrowning(CROWNING)).toEqual(CROWNING);
  });

  it("refuses anything malformed rather than credit part of it", () => {
    expect(parseHostedGalaxyCrowning({ ...CROWNING, sectorId: "S ABC" })).toBeUndefined();
    expect(parseHostedGalaxyCrowning({ ...CROWNING, winner: { ...CROWNING.winner, objectiveId: "BRIBERY" } })).toBeUndefined();
    expect(parseHostedGalaxyCrowning({ ...CROWNING, galaxyTiers: [{ ...CROWNING.galaxyTiers[0], tier: "PLANET" }] })).toBeUndefined();
    expect(parseHostedGalaxyCrowning({ ...CROWNING, galaxyTiers: [{ ...CROWNING.galaxyTiers[1], influence: -5 }] })).toBeUndefined();
    expect(parseHostedGalaxyCrowning({ ...CROWNING, galaxyTiers: Array.from({ length: 201 }, () => CROWNING.galaxyTiers[1]) })).toBeUndefined();
    expect(parseHostedGalaxyCrowning({ ...CROWNING, crownedAt: "soon" })).toBeUndefined();
  });

  it("gives each hosted sector a galaxy season id that no public season has", () => {
    expect(hostedGalaxySeasonId("s-abc")).toBe("hosted-s-abc");
    expect(isHostedGalaxySeasonId("hosted-s-abc")).toBe(true);
    expect(isHostedGalaxySeasonId("season-12")).toBe(false);
  });
});
