import { describe, expect, it } from "vitest";
import { emptyNetworkSiteCounts } from "@border-empires/shared";
import { networkSupplyHtml } from "./network-supply-html.js";

describe("industrial supply display", () => {
  it("shows what each frontier resource you hold is doing", () => {
    const supply={...emptyNetworkSiteCounts(), LUXURY_BIOTA:2, PRECURSOR_SALVAGE:3};
    const used={...supply, LUXURY_BIOTA:1};
    const html=networkSupplyHtml({supply,used});
    expect(html).toContain("Sedative biota ×2");
    expect(html).toContain("0 / 4 used");
    expect(html).toContain("4 spare");
    expect(html).toContain("+3% attack and defense");
    expect(html).not.toContain("manpower per refill");
  });
  it("shows biota used against held, and a shortfall even with no sites", () => {
    const supply={...emptyNetworkSiteCounts(), LUXURY_BIOTA:1};
    const towns=[{tileKey:"1,1",received:1,needed:1,manpowerTier:"CITY" as const},{tileKey:"2,2",received:1,needed:3,manpowerTier:"CITY" as const}];
    expect(networkSupplyHtml({supply,used:supply},towns)).toContain("2 / 2 used");
    expect(networkSupplyHtml({supply,used:supply},towns)).toContain("2 missing");
    const none=networkSupplyHtml({supply:emptyNetworkSiteCounts(),used:emptyNetworkSiteCounts()},[{tileKey:"1,1",received:0,needed:1,manpowerTier:"TOWN"}]);
    expect(none).toContain("Sedative biota ×0");
    expect(none).toContain("1 missing");
  });
  // Review of #3331: trades move whole sites, so 3 spare slots is 1 tradeable site, not 3.
  it("offers only whole spare sites for trade", () => {
    const supply={...emptyNetworkSiteCounts(), LUXURY_BIOTA:3};
    const towns=["1,1","2,2","3,3"].map(tileKey=>({tileKey,received:1,needed:1,manpowerTier:"CITY" as const}));
    const html=networkSupplyHtml({supply,used:{...supply,LUXURY_BIOTA:2}},towns);
    expect(html).toContain("3 spare · 1 site free to trade");
    const one=networkSupplyHtml({supply:{...supply,LUXURY_BIOTA:2},used:supply},towns);
    expect(one).toContain("1 spare");
    expect(one).not.toContain("free to trade");
  });
  it("keeps campaigns without developed sites unchanged", () => {
    expect(networkSupplyHtml(undefined)).toBe("");
    expect(networkSupplyHtml({supply:emptyNetworkSiteCounts(),used:emptyNetworkSiteCounts()})).toBe("");
  });
});
