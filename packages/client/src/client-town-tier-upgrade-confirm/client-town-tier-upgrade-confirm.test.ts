// Playtest Run 7: the upgrade went out on one tap, so players paid and fell into Unruly with no warning.
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import { confirmTownTierUpgrade, TOWN_CHANGED_TITLE, townTierUpgradeConfirmSheet } from "./client-town-tier-upgrade-confirm.js";

const townAt = (tier: NonNullable<Tile["town"]>["populationTier"], population: number): Tile =>
  ({ x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Aelwatch", type: "MARKET", populationTier: tier, population } }) as Tile;
const city = (tier: NonNullable<Tile["town"]>["populationTier"] = "CITY"): Tile => townAt(tier, 1_200_000);
const hallTile = { x: 2, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "CENSUS_HALL", status: "active" } } as Tile;

const setup = (withHall = false, town: Tile = city()) => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("1,1", town);
  if (withHall) state.tiles.set("2,1", hallTile);
  return { state, town };
};

describe("town tier upgrade confirm sheet", () => {
  it("lists the coin, the FOOD slot and the Unruly penalty when the next tier is short of biota", () => {
    const { state, town } = setup();
    state.manpowerBreakdown.biotaTowns = [{ tileKey: "1,1", received: 1, needed: 1, manpowerTier: "CITY" }];
    const sheet = townTierUpgradeConfirmSheet(state, town);
    expect(sheet?.title).toBe("Upgrade Aelwatch to Great City?");
    expect(sheet?.consequences[0]).toBe("80 coin");
    expect(sheet?.consequences[1]).toBe("Upkeep 6 → 18 coin a day");
    expect(sheet?.consequences[2]).toBe("1 more FOOD slot, for good");
    expect(sheet?.consequences[3]).toMatch(/^Will be Unruly as a Great City \(\d of 3 sedative biota\)/);
  });

  it("shows the Census Hall discount and no Unruly line when the next tier is fully supplied", () => {
    const { state, town } = setup(true);
    // Two sites (4 slots) cover the Great City's 3.
    state.manpowerBreakdown.biotaTowns = [{ tileKey: "1,1", received: 1, needed: 1, manpowerTier: "CITY" }];
    state.resourceSlots.bonusSupply = { supply: { LUXURY_BIOTA: 2, PRECURSOR_SALVAGE: 0 }, used: { LUXURY_BIOTA: 1, PRECURSOR_SALVAGE: 0 } };
    const sheet = townTierUpgradeConfirmSheet(state, town);
    expect(sheet?.consequences).toEqual(["40 coin (Census Hall −50%)", "Upkeep 6 → 18 coin a day", "1 more FOOD slot, for good"]);
  });

  // Review of PR 3356: a Town is never in the biota list (it needs none), so Town -> City had no warning.
  it("warns a Town becoming a City with no biota and no Vivarium", () => {
    const { state, town } = setup(false, townAt("TOWN", 150_000));
    const sheet = townTierUpgradeConfirmSheet(state, town);
    expect(sheet?.consequences[3]).toMatch(/^Will be Unruly as a City \(0 of 1 sedative biota\)/);
    expect(sheet?.shortfall).toEqual({ kind: "town", received: 0, needed: 1 });
  });

  it("sends only on Upgrade, with the town as it is then, and only while it is still at the asked tier", () => {
    const { state, town } = setup();
    let options: BreakPactSheetOptions | undefined;
    const send = vi.fn();
    const show = (o: BreakPactSheetOptions): boolean => { options = o; return true; };
    expect(confirmTownTierUpgrade({ state, town, currentTile: () => state.tiles.get("1,1"), send, show })).toBe(true);
    expect(send).not.toHaveBeenCalled();
    const renamed = { ...town, town: { ...town.town!, name: "Aelwatch Prime" } } as Tile;
    state.tiles.set("1,1", renamed);
    options?.onConfirm();
    expect(send).toHaveBeenCalledWith(renamed, expect.anything());
    state.tiles.set("1,1", city("GREAT_CITY"));
    options?.onConfirm();
    expect(send).toHaveBeenCalledTimes(1);
  });

  // Second review of PR 3356: the upgrade must never silently do nothing.
  it("tells the player when the town changed before Upgrade was pressed", () => {
    const { state, town } = setup();
    const shown: BreakPactSheetOptions[] = [];
    const send = vi.fn();
    const show = (o: BreakPactSheetOptions): boolean => { shown.push(o); return true; };
    confirmTownTierUpgrade({ state, town, currentTile: () => state.tiles.get("1,1"), send, show });
    state.tiles.set("1,1", { ...city(), ownerId: "rival" } as Tile);
    shown[0]?.onConfirm();
    expect(send).not.toHaveBeenCalled();
    expect(shown[1]?.title).toBe(TOWN_CHANGED_TITLE);
  });

  it("still asks, with the price, when the town's population isn't loaded", () => {
    const partial = { ...city(), town: { name: "Aelwatch", type: "MARKET", populationTier: "CITY" } } as Tile;
    const { state } = setup(true, partial);
    const sheet = townTierUpgradeConfirmSheet(state, partial);
    expect(sheet?.title).toBe("Upgrade Aelwatch to Great City?");
    expect(sheet?.consequences).toContain("40 coin (Census Hall −50%)");
    expect(sheet?.consequences).toContain("Population not loaded: the server checks it");
  });

  it("says the town changed rather than nothing when there is no upgrade to offer", () => {
    const { state } = setup(false, city("METROPOLIS"));
    const shown: BreakPactSheetOptions[] = [];
    const show = (o: BreakPactSheetOptions): boolean => { shown.push(o); return true; };
    expect(confirmTownTierUpgrade({ state, town: city("METROPOLIS"), currentTile: () => undefined, send: vi.fn(), show })).toBe(true);
    expect(shown[0]?.title).toBe(TOWN_CHANGED_TITLE);
  });

  it("asks again with the new price when it changed while the sheet was open", () => {
    const { state, town } = setup();
    const shown: BreakPactSheetOptions[] = [];
    const send = vi.fn();
    const show = (o: BreakPactSheetOptions): boolean => { shown.push(o); return true; };
    confirmTownTierUpgrade({ state, town, currentTile: () => state.tiles.get("1,1"), send, show });
    expect(shown[0]?.consequences[0]).toBe("80 coin");
    state.tiles.set("2,1", hallTile);
    shown[0]?.onConfirm();
    expect(send).not.toHaveBeenCalled();
    expect(shown[1]?.consequences[0]).toBe("40 coin (Census Hall −50%)");
    shown[1]?.onConfirm();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
