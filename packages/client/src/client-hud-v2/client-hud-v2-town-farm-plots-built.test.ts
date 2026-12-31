// Playtest Run 7 (citybuilder, grandparent): Farm Plots a player had built weren't listed on the town card.
import { describe, expect, it } from "vitest";
import { FARM_PLOT_FOOD_SLOT_SUPPLY, HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { townFarmPlotGroups } from "./client-hud-v2-town-farm-plots-built.js";
import { townScreenRegions } from "./client-hud-v2-town.js";

const structure = (type: string, status = "active", extra: Record<string, unknown> = {}) => ({ ownerId: "me", type, status, ...extra }) as never;
const FARM = FARM_PLOT_FOOD_SLOT_SUPPLY.FARM_PLOT ?? 0;
const HYDRO = FARM_PLOT_FOOD_SLOT_SUPPLY.HYDROGARDEN_PLOT ?? 0;

const setup = () => {
  const state = createInitialState();
  state.me = "me";
  const town = { x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: { name: "Alder", populationTier: "TOWN", population: 20_000 } as never } as Tile;
  state.tiles.set("5,5", town);
  const plot = (x: number, y: number, extra: Partial<Tile> = {}): void => {
    state.tiles.set(`${x},${y}`, { x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra } as Tile);
  };
  plot(4, 4, { economicStructure: structure("FARM_PLOT") });
  plot(4, 5, { economicStructure: structure("FARM_PLOT") });
  plot(4, 6, { economicStructure: structure("HYDROGARDEN_PLOT") });
  plot(6, 4, { economicStructure: structure("FARM_PLOT", "under_construction") });
  plot(6, 5, { economicStructure: structure("MANUFACTORY") });
  plot(6, 6);
  return { state, town };
};

describe("town card farm plots", () => {
  // Review of #3357: plots being built were left out, and a Hydrogarden Plot by Hydroworks showed too little FOOD.
  it("counts every plot of the town, with the FOOD the sim credits (a whole slot of it for standing side by side) and what is still building", () => {
    const { state, town } = setup();
    expect(townFarmPlotGroups(state, town)).toEqual([
      { heading: "3 Farm Plots", modifiers: [{ statLabel: "FOOD slots", valueText: `+${2 * FARM + 1}`, tone: "positive" }, { statLabel: "1 building", valueText: "", tone: "neutral" }] },
      { heading: "1 Hydrogarden Plot", modifiers: [{ statLabel: "FOOD slots", valueText: `+${HYDRO}`, tone: "positive" }] }
    ]);
    // Your Hydroworks within range adds the Hydrogarden bonus, as the sim does.
    state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", economicStructure: structure("HYDROWORKS") } as Tile);
    expect(townFarmPlotGroups(state, town)[1]?.modifiers[0]?.valueText).toBe(`+${HYDRO + HYDROWORKS_HYDROGARDEN_FOOD_SLOT_BONUS}`);
  });

  it("gives a switched-off plot no FOOD, and an upgrading one a Farm Plot's", () => {
    const { state, town } = setup();
    state.tiles.set("4,4", { ...state.tiles.get("4,4")!, economicStructure: structure("FARM_PLOT", "active", { inactiveReason: "manual" }) });
    state.tiles.set("4,6", { ...state.tiles.get("4,6")!, economicStructure: structure("HYDROGARDEN_PLOT", "under_construction") });
    expect(townFarmPlotGroups(state, town)).toEqual([
      { heading: "3 Farm Plots", modifiers: [{ statLabel: "FOOD slots", valueText: `+${FARM}`, tone: "positive" }, { statLabel: "1 building", valueText: "", tone: "neutral" }, { statLabel: "1 off", valueText: "", tone: "neutral" }] },
      { heading: "1 Hydrogarden Plot", modifiers: [{ statLabel: "FOOD slots", valueText: `+${FARM}`, tone: "positive" }, { statLabel: "1 upgrading", valueText: "", tone: "neutral" }] }
    ]);
  });

  it("lists them under In this town", () => {
    const { state, town } = setup();
    const view: TileMenuView = { title: "Alder", subtitle: "", tabs: ["overview"], overviewLines: [], actions: [], buildings: [], crystal: [] };
    const left = townScreenRegions({ town, focus: town, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined, farmPlots: townFarmPlotGroups(state, town) }).left;
    expect(left).toContain("In this town");
    expect(left).toContain("3 Farm Plots");
    expect(left).toContain("1 building</span>");
    expect(left).toContain("1 Hydrogarden Plot");
  });
});
