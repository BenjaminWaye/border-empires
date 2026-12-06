import { describe, expect, it } from "vitest";

import { buildToughestTarget } from "./daily-story-combat.js";

// "Held the Line" is judged by garrisons, not total tiles (owner, 2026-12-06).
// Day 8 digest: Whitlock had 5,060 manpower thrown at them and "lost only 187
// tiles" -- but frontier is free to take and decays when cut off, so the copy
// couldn't tell shed frontier from a broken core.

const whitlock = (repelled: number, lost: number) => ({
  defenderId: "whitlock",
  defenderName: "House Whitlock",
  manpowerSpentAgainst: 5060,
  garrisonAssaultsRepelled: repelled,
  garrisonTilesLost: lost
});

// Lost 187 tiles gross, a fifth of the realm: the old rule said Under Siege.
const heavyFrontierLoss = [
  { playerId: "whitlock", playerName: "House Whitlock", tilesGained24h: 0, tilesLost24h: 187, net24h: -187, tilesOwned: 750 }
];

describe("buildToughestTarget garrison verdict", () => {
  it("holds the line when only frontier fell, however many tiles that was", () => {
    const event = buildToughestTarget(whitlock(0, 0), heavyFrontierLoss, "whitlock");
    expect(event?.headline).toBe("Held the Line");
    expect(event?.text).toBe("Rivals hurled 5,060 manpower at House Whitlock today, yet not a single garrisoned tile fell.");
  });

  it("holds the line when at least two in three garrison assaults were thrown back", () => {
    const event = buildToughestTarget(whitlock(41, 6), heavyFrontierLoss, undefined);
    expect(event?.headline).toBe("Held the Line");
    expect(event?.text).toBe(
      "Rivals hurled 5,060 manpower at House Whitlock today, yet 41 assaults broke on their garrisons and only 6 garrisoned tiles fell."
    );
    expect(buildToughestTarget(whitlock(2, 1), [], undefined)?.headline).toBe("Held the Line");
  });

  it("is under siege when the garrisons broke, even if the realm barely shrank", () => {
    const event = buildToughestTarget(whitlock(1, 2), [], undefined);
    expect(event?.headline).toBe("Under Siege");
    expect(event?.text).toBe(
      "House Whitlock was the most attacked empire today — rivals hurled 5,060 manpower at them and took 2 garrisoned tiles, with only 1 assault thrown back."
    );
  });

  it("says so when no garrison assault was thrown back", () => {
    const event = buildToughestTarget(whitlock(0, 12), heavyFrontierLoss, undefined);
    expect(event?.headline).toBe("Under Siege");
    expect(event?.text).toBe(
      "House Whitlock was the most attacked empire today — rivals hurled 5,060 manpower at them and took 12 garrisoned tiles, with not one assault thrown back, leaving their realm 20% smaller."
    );
  });

  it("falls back to realm shrink when the sim sends no garrison counts", () => {
    const event = buildToughestTarget({ defenderId: "whitlock", defenderName: "House Whitlock", manpowerSpentAgainst: 5060 }, heavyFrontierLoss, undefined);
    expect(event?.headline).toBe("Under Siege");
  });
});
