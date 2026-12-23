import { describe, expect, it } from "vitest";

import { BANNER_DESIGN_INDEX } from "./muster-banner-cloth-material.js";
import { BANNER_WAYSTATION_DESIGN_PATCH, BANNER_WAYSTATION_PAINT_PATCH } from "./muster-banner-waystation-designs.js";

describe("muster banner design index", () => {
  it("gives every flag design its own livery, the standard one 0", () => {
    expect(BANNER_DESIGN_INDEX.default).toBe(0);
    expect(new Set(Object.values(BANNER_DESIGN_INDEX)).size).toBe(Object.keys(BANNER_DESIGN_INDEX).length);
    expect(BANNER_DESIGN_INDEX["flag-aether-circuit"]).toBe(2);
    expect(BANNER_DESIGN_INDEX["flag-warp-chevron"]).toBe(3);
  });

  it("paints the waystation standards on the indices the overlay writes", () => {
    expect(BANNER_WAYSTATION_DESIGN_PATCH).toContain(`abs(vBannerDesign - ${BANNER_DESIGN_INDEX["flag-aether-circuit"]}.0)`);
    expect(BANNER_WAYSTATION_DESIGN_PATCH).toContain(`abs(vBannerDesign - ${BANNER_DESIGN_INDEX["flag-warp-chevron"]}.0)`);
    expect(BANNER_WAYSTATION_DESIGN_PATCH).toContain(`abs(vBannerDesign - ${BANNER_DESIGN_INDEX["flag-void-legion"]}.0)`);
  });

  it("paints the Void Legion standard's black bands and light, and keeps it out of gold", () => {
    expect(BANNER_WAYSTATION_PAINT_PATCH).toContain("voidSet");
    expect(BANNER_WAYSTATION_PAINT_PATCH).toContain("gBannerGlow += voidGlowMask");
  });
});
