// Playtest Run 7: a town tier upgrade closed the sheet and nothing said it had landed (the feed line is admin-only).
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { emitTownTierUpgrades } from "./client-town-tier-upgrade-detect.js";
import { createInitialTownTierUpgradeFxState } from "./client-town-tier-upgrade-fx.js";
import { announceTownTierUpgrade, townTierUpgradeResultLabel } from "./client-town-tier-upgrade-result.js";

const town = (tier: NonNullable<Tile["town"]>["populationTier"], ownerId = "me"): Tile =>
  ({ x: 3, y: 4, terrain: "LAND", ownerId, ownershipState: "SETTLED", townPopulationTier: tier, town: { name: "Aelwatch", type: "MARKET", populationTier: tier, population: 1 } }) as Tile;

describe("town tier upgrade result", () => {
  it("names the town and its new tier, with the Unruly shortfall when short of biota", () => {
    expect(townTierUpgradeResultLabel("Aelwatch", "CITY", undefined)).toBe("Aelwatch is now a City");
    expect(townTierUpgradeResultLabel("Aelwatch", "METROPOLIS", { received: 2, needed: 6 })).toBe("Aelwatch is now a Monumental City · Unruly: 2 of 6 biota");
  });

  it("marks the town when the server's update shows the new tier, and not for a rival's town", () => {
    const announce = vi.fn();
    const run = (before: Tile, after: Tile): void =>
      emitTownTierUpgrades({
        state: { me: "me", tiles: new Map([["3,4", after]]), ...createInitialTownTierUpgradeFxState() },
        tileUpdates: [{ x: 3, y: 4 }],
        previousTileByKey: new Map([["3,4", before]]),
        keyFor: (x, y) => `${x},${y}`,
        nowMs: 1,
        pushFeed: () => undefined,
        announce
      });
    run(town("TOWN"), town("CITY"));
    expect(announce).toHaveBeenCalledWith({ key: "3,4", x: 3, y: 4, tier: "CITY", townName: "Aelwatch" });
    run(town("TOWN", "rival"), town("CITY", "rival"));
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it("forecasts Unruly from the biota list the client still holds at the old tier", () => {
    const state = createInitialState();
    state.manpowerBreakdown.biotaTowns = [{ tileKey: "3,4", received: 1, needed: 1, manpowerTier: "CITY" }];
    const show = vi.fn();
    announceTownTierUpgrade(state, { key: "3,4", x: 3, y: 4, tier: "GREAT_CITY", townName: "Aelwatch" }, show);
    expect(show).toHaveBeenCalledWith(3, 4, expect.stringMatching(/^Aelwatch is now a Great City · Unruly: \d of 3 biota$/));
  });
});
