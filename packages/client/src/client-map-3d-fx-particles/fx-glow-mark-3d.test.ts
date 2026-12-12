import { describe, expect, it } from "vitest";
import { AdditiveBlending, MeshBasicMaterial, NormalBlending, RingGeometry } from "three";
import { createFxGlowMark3D } from "./fx-glow-mark-3d.js";

describe("3D glow mark", () => {
  it("draws a darker normal-blended underlay before the additive glow (regression: violet rings washed out on grass)", () => {
    const geometry = new RingGeometry(0.86, 1, 16);
    const mark = createFxGlowMark3D(geometry, [0.48, 0.23, 1]);
    const glow = mark.mesh.material as MeshBasicMaterial;
    const under = mark.underlay.material as MeshBasicMaterial;
    expect(glow.blending).toBe(AdditiveBlending);
    expect(under.blending).toBe(NormalBlending);
    expect(mark.underlay.parent).toBe(mark.mesh);
    expect(mark.underlay.renderOrder).toBeLessThan(mark.mesh.renderOrder);
    expect(under.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(glow.color.getHSL({ h: 0, s: 0, l: 0 }).l);

    mark.setOpacity(0.8);
    expect(glow.opacity).toBeCloseTo(0.8, 5);
    expect(under.opacity).toBeGreaterThan(0);
    mark.setOpacity(0);
    expect(under.opacity).toBe(0);
    mark.dispose();
    geometry.dispose();
  });

  it("skips the underlay for white glows", () => {
    const geometry = new RingGeometry(0.86, 1, 16);
    const mark = createFxGlowMark3D(geometry, [1, 1, 1]);
    mark.setOpacity(1);
    expect(mark.underlay.visible).toBe(false);
    expect((mark.underlay.material as MeshBasicMaterial).opacity).toBe(0);
    mark.dispose();
    geometry.dispose();
  });
});
