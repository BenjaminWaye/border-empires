// @vitest-environment happy-dom
// Fast playtest run 9, pt-techtree: "Need a free CRYSTAL slot" never said the Aether Condenser makes one, so they
// scouted for a vein for eight minutes and found the building by accident.
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { buildListHtml } from "./client-hud-v2-build-list.js";
import { buildEffects } from "./client-hud-v2-build-effects.js";
import { setFarmPlotPointerState } from "./client-hud-v2-farm-plot-pointer.js";
import { minorActionButtonHtml } from "./client-hud-v2-minor-button.js";
import { slotSupplierManifestFor, slotSupplierPointerClick, slotSupplierPointerFor } from "./client-hud-v2-slot-supplier-pointer.js";

const mine = (x: number, y: number, extra: Record<string, unknown> = {}): Tile =>
  ({ x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", ...extra }) as unknown as Tile;

const stateWith = (techIds: string[]) => {
  const s = createInitialState();
  s.me = "me";
  s.manpower = 0;
  s.techIds = techIds;
  for (let x = 4; x <= 6; x += 1) for (let y = 4; y <= 6; y += 1) s.tiles.set(`${x},${y}`, mine(x, y));
  s.tiles.set("5,5", mine(5, 5, { town: { type: "MARKET", populationTier: "TOWN", name: "Alder" } }));
  s.tileActionMenu.currentTileKey = "9,9";
  setFarmPlotPointerState(s);
  return s;
};
const build = (s: ReturnType<typeof stateWith>, type: string, status: string): void => {
  s.tiles.set("4,4", mine(4, 4, { economicStructure: { type, ownerId: "me", status } }));
  s.tilesRevision += 1;
};
const NEED = "Need a free CRYSTAL slot";
const tower = { id: "build_observatory", label: "Build Aether Tower", disabled: true, disabledReason: NEED } as unknown as TileActionDef;

afterEach(() => setFarmPlotPointerState(undefined));

describe("the link from a build short of a slot to the building that supplies it", () => {
  // Regression (fast playtest run 15, pt-techtree): the row said only "Need a free CRYSTAL slot", never the manpower to save for.
  it("keeps the price on a row short of a slot", () => {
    const html = buildListHtml({ buildings: [{ ...tower, cost: "100 manpower" }], category: undefined, selection: undefined, focusLabel: "", focusHighlighted: false, emptyText: "" } as unknown as Parameters<typeof buildListHtml>[0]);
    expect(html).toContain(`${NEED} · 100 manpower`);
  });

  it("names the Condenser once it is researched, even while short of manpower", () => {
    stateWith([]);
    expect(slotSupplierPointerFor(NEED)).toBeUndefined();
    stateWith(["crystal-lattices"]);
    expect(slotSupplierPointerFor(NEED)).toEqual({ x: 5, y: 5, actionId: "build_aether_condenser", label: "Aether Condenser in Alder" });
    expect(slotSupplierPointerFor("Need 2 free CRYSTAL slots (have 1)")).toBeDefined();
    expect(slotSupplierPointerFor("Need a free TITANIUM slot")).toBeUndefined();
    expect(slotSupplierPointerFor("Need a free FOOD slot")).toBeUndefined();
    expect(slotSupplierPointerFor("Need 40 coin")).toBeUndefined();
  });

  it("goes while one is on its way, and stays beside a standing Condenser but not a standing Works", () => {
    const s = stateWith(["crystal-lattices", "alchemy"]);
    build(s, "AETHER_CONDENSER", "under_construction");
    expect(slotSupplierPointerFor(NEED)).toBeUndefined();
    build(s, "AETHER_CONDENSER", "active");
    expect(slotSupplierPointerFor(NEED)).toBeDefined();
    expect(slotSupplierPointerFor("Need a free TITANIUM slot")?.actionId).toBe("build_titanium_works");
    build(s, "TITANIUM_WORKS", "active");
    expect(slotSupplierPointerFor("Need a free TITANIUM slot")).toBeUndefined();
  });

  it("shows beside the greyed build in both lists, and its tap opens the town with the building picked", () => {
    stateWith(["crystal-lattices"]);
    const host = document.createElement("div");
    host.innerHTML = minorActionButtonHtml(tower, "", "");
    const [row, link] = Array.from(host.querySelectorAll("button"));
    expect(row!.disabled).toBe(true);
    expect(link!.textContent).toBe("Aether Condenser in Alder ›");
    const go = vi.fn();
    expect(slotSupplierPointerClick(row!, go)).toBe(false);
    expect(slotSupplierPointerClick(link!, go)).toBe(true);
    expect(go).toHaveBeenCalledWith(5, 5, "build_aether_condenser");
    expect(buildListHtml({ buildings: [tower], focusLabel: "", focusHighlighted: false, selection: undefined, category: undefined, emptyText: "", targetKey: "9,9", placeLabel: "Place" })).toContain("Build Aether Condenser in Alder →");
  });

  // Regression (fast playtest run 12, pt-predator): "Need a free UMBRITE slot" with nothing to say where one comes from.
  it("opens the Manifest that leads to an unresearched supplier, the first one first", () => {
    const s = stateWith([]);
    s.techCatalog = [{ id: "workshops", name: "Workshops", tier: 2, prereqIds: ["root"] }, { id: "root", name: "Tooling", tier: 1 }] as unknown as typeof s.techCatalog;
    const siege = { ...tower, id: "build_observatory", disabledReason: "Need a free UMBRITE slot" } as TileActionDef;
    expect(slotSupplierManifestFor(siege.disabledReason)).toEqual({ techId: "root", label: "Umbrite Works: Tooling (1 of 2)" });
    expect(buildListHtml({ buildings: [siege], focusLabel: "", focusHighlighted: false, selection: undefined, category: undefined, emptyText: "", targetKey: "9,9", placeLabel: "Place" })).toContain('data-view-tech="root"');
    s.techIds = ["root", "workshops"];
    expect(slotSupplierManifestFor(siege.disabledReason)).toBeUndefined();
  });

  it("lists the slot a supplier gives", () => {
    expect(buildEffects("build_aether_condenser")[0]?.text).toBe("+1 CRYSTAL slot");
  });
});
