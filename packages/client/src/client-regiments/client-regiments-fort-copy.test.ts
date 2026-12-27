import { afterEach, describe, expect, it } from "vitest";
import { structureInfoForKey } from "../client-map-display.js";
import { structureModelBriefFor } from "../client-structure-info-catalog/structure-model-briefs.js";
import { regimentFortStat, regimentFortifyDetail, regimentSiegeStat, regimentStructureRole } from "./client-regiments-fort-copy.js";
import { applyRegimentsMessage, resetClientRegiments } from "./client-regiments-state.js";

// Owner 2026-12-27: with regiments on a fort is a base with the same wall at every tier, and siege engines only break walls.
describe("fort and siege copy with regiments on", () => {
  afterEach(() => resetClientRegiments());

  it("sells a fort by the regiments it holds and an engine by the wall it leaves", () => {
    expect(regimentFortStat("FORT")).toBe("3 regiments · walls ×2");
    expect(regimentFortStat("THUNDER_BASTION")).toBe("9 regiments · walls ×2");
    expect(regimentFortStat("PALISADE")).toBe("Walls ×1.35");
    expect(regimentSiegeStat("DREAD_TOWER")).toBe("Walls ×2 → ×1.2 · Range 7");
  });

  // Seen in the game 2026-12-27: a longer line ran off the edge of the picker.
  it("keeps every tier's line short enough for the picker's row", () => {
    for (const variant of ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"] as const) expect(regimentFortStat(variant).length).toBeLessThanOrEqual(24);
    for (const variant of ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"] as const) expect(regimentSiegeStat(variant).length).toBeLessThanOrEqual(26);
  });

  it("only speaks up while regiments are on", () => {
    expect(regimentStructureRole("FORT")).toBeUndefined();
    expect(regimentFortifyDetail(false)).toBeUndefined();
    expect(structureModelBriefFor("THUNDER_BASTION").role).toContain("6.5x");
    applyRegimentsMessage({ type: "REGIMENTS", enabled: true, serverNow: 0, regiments: [] });
    expect(structureModelBriefFor("THUNDER_BASTION").role).toContain("Holds regiments");
    expect(structureModelBriefFor("DREAD_TOWER").role).toContain("Breaks fort walls");
    expect(structureInfoForKey("THUNDER_BASTION", { formatCooldownShort: String, prettyToken: String } as never).modifiers.map((m) => `${m.statLabel} ${m.valueText}`)).toEqual(["Regiments 9", "Walls ×2"]);
    expect(structureInfoForKey("DREAD_TOWER", { formatCooldownShort: String, prettyToken: String } as never).modifiers.map((m) => `${m.statLabel} ${m.valueText}`)).toEqual(["Fort walls ×2 → ×1.2"]);
  });
});
