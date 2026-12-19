// Playtest Run 7: the upgrade went out on one tap, so players paid and fell into Unruly with no warning.
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { confirmTownTierUpgrade, townTierUpgradeConfirmSheet } from "./client-town-tier-upgrade-confirm.js";

const city = (tier: NonNullable<Tile["town"]>["populationTier"] = "CITY"): Tile =>
  ({ x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Aelwatch", type: "MARKET", populationTier: tier, population: 1_200_000 } }) as Tile;

const setup = (withHall = false) => {
  const state = createInitialState();
  state.me = "me";
  const town = city();
  state.tiles.set("1,1", town);
  if (withHall) state.tiles.set("2,1", { x: 2, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "CENSUS_HALL", status: "active" } } as Tile);
  return { state, town };
};

describe("town tier upgrade confirm sheet", () => {
  it("lists the coin, the FOOD slot and the Unruly penalty when the next tier is short of biota", () => {
    const { state, town } = setup();
    state.manpowerBreakdown.biotaTowns = [{ tileKey: "1,1", received: 1, needed: 1, manpowerTier: "CITY" }];
    const sheet = townTierUpgradeConfirmSheet(state, town);
    expect(sheet?.title).toBe("Upgrade Aelwatch to Great City?");
    expect(sheet?.consequences[0]).toBe("80 coin");
    expect(sheet?.consequences[1]).toBe("1 more FOOD slot, for good");
    expect(sheet?.consequences[2]).toMatch(/^Will be Unruly as a Great City \(\d of 3 sedative biota\)/);
  });

  it("shows the Census Hall discount and no Unruly line when supplied", () => {
    const { state, town } = setup(true);
    const sheet = townTierUpgradeConfirmSheet(state, town);
    expect(sheet?.consequences).toEqual(["60 coin (Census Hall −25%)", "1 more FOOD slot, for good"]);
  });

  it("sends only on Upgrade, and only while the town is still at the asked tier", () => {
    const { state, town } = setup();
    let options: BreakPactSheetOptions | undefined;
    const send = vi.fn();
    const show = (o: BreakPactSheetOptions): boolean => { options = o; return true; };
    expect(confirmTownTierUpgrade({ state, town, currentTile: () => state.tiles.get("1,1"), send, show })).toBe(true);
    expect(send).not.toHaveBeenCalled();
    options?.onConfirm();
    expect(send).toHaveBeenCalledTimes(1);
    state.tiles.set("1,1", city("GREAT_CITY"));
    options?.onConfirm();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
