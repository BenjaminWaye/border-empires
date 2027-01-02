import { describe, expect, it } from "vitest";
import { applyRegimentsMessage, resetClientRegiments } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { StructureTierOption, Tile } from "../client-types.js";
import { fortTierOptionsForTile, siegeTierOptionsForTile, tierRowAvailability } from "./client-structure-tier-options.js";

const AFC_KEY = "8,8";
const tileAt = (overrides: Partial<Tile> = {}): Tile => ({ x: 3, y: 3, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...overrides } as Tile);

const playerState = (techIds: string[], installed: string[] = techIds) => {
  const state = createInitialState();
  state.me = "me";
  state.gold = 10_000;
  state.manpower = 10_000;
  state.techIds = techIds;
  state.techCatalog = [
    { id: "masonry", name: "Titanium Forge Module" },
    { id: "fortified-walls", name: "Fortified Walls" },
    { id: "steelworking", name: "Steelworking" },
    { id: "leatherworking", name: "Umbrite Rigging Module" },
    { id: "siegecraft", name: "Siegecraft" }
  ] as never;
  Object.assign(state.resourceSlots.supply, { FOOD: 9, TITANIUM: 9, UMBRITE: 9 });
  state.tiles.set(AFC_KEY, tileAt({ x: 8, y: 8, afc: { ownerId: "me", status: "active", modules: installed } }));
  return state;
};

const summary = (options: StructureTierOption[]) => options.map((entry) => [entry.label, entry.disabled ? entry.disabledReason : "ok"]);

describe("fortTierOptionsForTile", () => {
  it("offers every tier on bare ground, each lock explained instead of hidden", () => {
    const state = playerState(["masonry", "fortified-walls"]);
    expect(summary(fortTierOptionsForTile(state, tileAt()))).toEqual([
      ["Palisade", "ok"],
      ["Fort", "ok"],
      ["Titanium Bastion", "ok"],
      ["Thunder Bastion", "Requires Steelworking"]
    ]);
  });

  it("shows each tier's perimeter next to its defense", () => {
    const state = playerState(["masonry", "fortified-walls", "steelworking"]);
    expect(fortTierOptionsForTile(state, tileAt()).map((entry) => entry.stat)).toEqual([
      "Defense ×1.35 · perimeter ×1.12, 1 tile out",
      "Defense ×2.50 · perimeter ×1.50, 2 tiles out",
      "Defense ×4.00 · perimeter ×1.75, 2 tiles out",
      "Defense ×6.50 · perimeter ×2.10, 2 tiles out"
    ]);
  });

  it("lets a player pick a cheaper tier than their best", () => {
    const state = playerState(["masonry", "fortified-walls", "steelworking"]);
    const fort = fortTierOptionsForTile(state, tileAt()).find((entry) => entry.label === "Fort");
    expect(fort).toMatchObject({ structureType: "FORT", tier: "FORT", disabled: false });
  });

  it("explains a researched-but-uninstalled Titanium Forge Module (the waystation case) and keeps Palisade buildable", () => {
    const state = playerState(["masonry"], []);
    expect(summary(fortTierOptionsForTile(state, tileAt()))).toEqual([
      ["Palisade", "ok"],
      ["Fort", "Install Titanium Forge Module on an active AFC"],
      ["Titanium Bastion", "Requires Fortified Walls"],
      ["Thunder Bastion", "Requires Steelworking"]
    ]);
  });

  it("points a player without the module at it", () => {
    const fort = fortTierOptionsForTile(playerState([]), tileAt()).find((entry) => entry.label === "Fort");
    expect(fort).toMatchObject({ disabled: true, disabledReason: "Requires Titanium Forge Module", techLinkId: "masonry" });
  });

  it("only offers tiers above a standing fort (skipping allowed), and drops Palisade once fortified", () => {
    const state = playerState(["masonry", "fortified-walls", "steelworking"]);
    expect(fortTierOptionsForTile(state, tileAt({ fort: { ownerId: "me", status: "active", variant: "FORT" } })).map((entry) => entry.label))
      .toEqual(["Titanium Bastion", "Thunder Bastion"]);
    expect(fortTierOptionsForTile(state, tileAt({ fort: { ownerId: "me", status: "active", variant: "PALISADE" } })).map((entry) => entry.label))
      .toEqual(["Fort", "Titanium Bastion", "Thunder Bastion"]);
    expect(fortTierOptionsForTile(state, tileAt({ fort: { ownerId: "me", status: "active", variant: "THUNDER_BASTION" } }))).toEqual([]);
  });

  it("reports a slot shortfall for one tier without blocking the others", () => {
    const state = playerState(["masonry", "fortified-walls"]);
    state.resourceSlots.supply.TITANIUM = 1;
    expect(summary(fortTierOptionsForTile(state, tileAt())).slice(1, 3)).toEqual([
      ["Fort", "ok"],
      ["Titanium Bastion", "Need 2 free TITANIUM slots (have 1)"]
    ]);
  });

  it("adds the garrison step to the cost on a FRONTIER tile", () => {
    const state = playerState(["masonry"]);
    const [palisade] = fortTierOptionsForTile(state, tileAt({ ownershipState: "FRONTIER" }));
    expect(palisade?.cost).toContain("+ garrison");
  });
});

describe("siegeTierOptionsForTile", () => {
  // Regression (fast playtest run 13, pt-grandparent): a "free" Fort went on to spend about 200 manpower, unannounced.
  it("says what the fort goes on to garrison around it", () => {
    const state = playerState(["masonry"]);
    const put = (x: number, y: number, overrides: Partial<Tile>): void => void state.tiles.set(`${x},${y}`, tileAt({ x, y, ownershipState: "FRONTIER", ...overrides }));
    put(4, 3, {});
    put(5, 5, {});
    put(2, 3, { resource: "FARM" }); // follows its own switch
    put(3, 2, { ownerId: "ai-1" });
    put(6, 3, {}); // outside the perimeter
    put(3, 4, {}); // out of reach: the server garrisons nothing there (review of PR 3437)
    state.serverReach = new Set(["4,3", "5,5", "2,3", "6,3"]);
    const cost = (label: string): string | undefined => fortTierOptionsForTile(state, tileAt()).find((entry) => entry.label === label)?.cost;
    expect(cost("Fort")).toContain(`then garrisons 2 tiles around it (${2 * state.settleManpowerCost} manpower)`);
    expect(cost("Palisade")).toContain("then garrisons 1 tile around it");
    state.tiles.delete("4,3");
    expect(cost("Palisade")).not.toContain("then garrisons");
  });

  it("offers every siege tier with its own lock", () => {
    const state = playerState(["leatherworking", "siegecraft"]);
    expect(summary(siegeTierOptionsForTile(state, tileAt(), false))).toEqual([
      ["Siege Battery", "ok"],
      ["Siege Tower", "ok"],
      ["Dread Tower", "Requires standing-army"]
    ]);
  });

  it("shows each siege tier's attack and range (5 / 6 / 7)", () => {
    const state = playerState(["leatherworking", "siegecraft", "standing-army"]);
    expect(siegeTierOptionsForTile(state, tileAt(), false).map((option) => option.stat)).toEqual([
      "Attack ×1.60 · Range 5",
      "Attack ×1.80 · Range 6",
      "Attack ×2.00 · Range 7"
    ]);
  });

  it("blocks every tier outside reach", () => {
    const state = playerState(["leatherworking"]);
    expect(siegeTierOptionsForTile(state, tileAt({ ownershipState: "FRONTIER" }), true)[0]).toMatchObject({ disabled: true, disabledReason: "Outside your reach" });
  });
});

describe("tierRowAvailability", () => {
  it("is enabled while any tier is", () => {
    expect(tierRowAvailability([{ disabled: true, disabledReason: "x" } as StructureTierOption, { disabled: false } as StructureTierOption])).toEqual({ disabled: false });
  });

  it("prefers a non-tech reason so the menu doesn't hide the row as tech-locked", () => {
    const options = [
      { disabled: true, disabledReason: "Need a free FOOD slot" },
      { disabled: true, disabledReason: "Requires Titanium Forge Module" }
    ] as StructureTierOption[];
    expect(tierRowAvailability(options)).toEqual({ disabled: true, disabledReason: "Need a free FOOD slot" });
  });
});

describe("forts as regiment homes (playtest 2026-12-27)", () => {
  it("says how many regiments each tier holds, only while regiments are on", () => {
    const stats = () => fortTierOptionsForTile(createInitialState(), { x: 1, y: 1, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" }).map((tier) => tier.stat);
    expect(stats().join()).not.toContain("regiment");
    applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 1, regiments: [] }, 1);
    try {
      expect(stats()).toEqual(["Walls ×1.35", "3 regiments · walls ×2", "4 regiments · walls ×2", "9 regiments · walls ×2"]);
    } finally {
      resetClientRegiments();
    }
  });
});
