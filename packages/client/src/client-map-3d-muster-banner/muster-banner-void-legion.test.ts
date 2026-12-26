import { InstancedMesh, Scene } from "three";
import { describe, expect, it } from "vitest";

import { createMusterOverlay } from "../client-map-3d-muster-overlay.js";
import { BANNER_DESIGN_INDEX } from "./muster-banner-cloth-material.js";

const named = (scene: Scene, name: string): InstancedMesh => scene.children.find((child) => child.name === name) as InstancedMesh;

describe("Void Legion standard on the map", () => {
  it("draws its own black plinth, gunmetal and light rings in place of the default plinth and metal, and keeps the cloth and enamel", () => {
    const scene = new Scene();
    const overlay = createMusterOverlay(scene);
    overlay.addMuster(0, 0, 0, 0.5, "#cc3333", false, 1, 1, 0, "flag-void-legion");
    overlay.addMuster(1, 0, 0, 0.5, "#3366cc", false, 2, 1, 0, "default");
    overlay.addMuster(2, 0, 0, 0.5, "#33cc66", false, 3, 1, 0, "flag-void-legion");
    overlay.commit();
    expect(named(scene, "muster-banner-body").count).toBe(1);
    expect(named(scene, "muster-banner-metal").count).toBe(1);
    expect(named(scene, "muster-banner-enamel").count).toBe(3);
    expect(named(scene, "muster-banner-cloth").count).toBe(3);
    for (const part of ["plinth", "metal", "ring", "halo"]) {
      expect(named(scene, `muster-void-legion-${part}`).count, part).toBe(2);
      expect(named(scene, `muster-void-legion-${part}`).visible, part).toBe(true);
    }
    // The default flag comes first, the two Void Legion flags after it, painted as design 4.
    const design = named(scene, "muster-banner-cloth").geometry.getAttribute("aBannerDesign");
    expect([design.getX(0), design.getX(1), design.getX(2)]).toEqual([0, BANNER_DESIGN_INDEX["flag-void-legion"], BANNER_DESIGN_INDEX["flag-void-legion"]]);
    overlay.clear();
    overlay.commit();
    expect(named(scene, "muster-void-legion-plinth").visible).toBe(false);
    overlay.dispose();
    expect(scene.children.some((child) => child.name.startsWith("muster-void-legion"))).toBe(false);
  });
});
