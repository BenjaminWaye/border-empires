// Playtest Run 7: a town tier upgrade closed the sheet and nothing said it had landed (the feed line is admin-only).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { emitTownTierUpgrades } from "./client-town-tier-upgrade-detect.js";
import { createInitialTownTierUpgradeFxState } from "./client-town-tier-upgrade-fx.js";
import {
  announceTownTierUpgrade,
  rememberTownTierUpgradeForecast,
  resetTownTierUpgradeResults,
  townTierUpgradeNote,
  townTierUpgradeResultLabel,
  UPGRADE_NOTE_MS
} from "./client-town-tier-upgrade-result.js";

const town = (tier: NonNullable<Tile["town"]>["populationTier"], ownerId = "me"): Tile =>
  ({ x: 3, y: 4, terrain: "LAND", ownerId, ownershipState: "SETTLED", townPopulationTier: tier, town: { name: "Aelwatch", type: "MARKET", populationTier: tier, population: 1 } }) as Tile;

beforeEach(() => resetTownTierUpgradeResults());

describe("town tier upgrade result", () => {
  it("names the town and its new tier, with the Unruly shortfall when short of biota", () => {
    expect(townTierUpgradeResultLabel("Aelwatch", "CITY", undefined)).toBe("Aelwatch is now a City");
    expect(townTierUpgradeResultLabel("Aelwatch", "METROPOLIS", { kind: "town", received: 2, needed: 6 })).toBe("Aelwatch is now a Monumental City · Unruly: 2 of 6 biota");
    expect(townTierUpgradeResultLabel("Aelwatch", "CITY", { kind: "shared", shortBy: 1 })).toBe("Aelwatch is now a City · biota short by 1");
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

  // Review of PR 3356: the player update after the tile update still lists the town at its old tier (a Town not
  // at all), so the marker must use the forecast the player confirmed.
  it("uses the biota forecast confirmed before the upgrade, not the stale breakdown", () => {
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("3,4", town("CITY"));
    rememberTownTierUpgradeForecast("3,4", { kind: "town", received: 0, needed: 1 }, 1_000);
    const show = vi.fn();
    announceTownTierUpgrade(state, { key: "3,4", x: 3, y: 4, tier: "CITY", townName: "Aelwatch" }, 2_000, show);
    expect(show).toHaveBeenCalledWith(3, 4, "Aelwatch is now a City · Unruly: 0 of 1 biota");
  });

  it("shows the result on the town screen while the map marker waits behind it", () => {
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("3,4", town("CITY"));
    announceTownTierUpgrade(state, { key: "3,4", x: 3, y: 4, tier: "CITY", townName: "Aelwatch" }, 5_000, vi.fn());
    expect(townTierUpgradeNote("3,4", 5_001)).toMatch(/^Aelwatch is now a City/);
    expect(townTierUpgradeNote("3,4", 5_000 + UPGRADE_NOTE_MS)).toBeUndefined();
  });
});
