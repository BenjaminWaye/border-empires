import { InstancedMesh, Scene, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { createAfcModuleDeliveryFxLayer } from "../client-map-3d-afc-module-delivery-fx.js";
import { AFC_MODULE_FAMILY_TECH_IDS, createAfcOverlayGroup } from "../client-map-3d-afc-module-family.js";
import { AFC_MODULE_LEAD_MS, AFC_MODULE_TOUCHDOWN_MS } from "./client-afc-module-landing-timeline.js";

const drawn = (scene: Object3D): number => scene.children.reduce((sum, child) => (child instanceof InstancedMesh ? sum + child.count : sum), 0);

// Owner request 2026-12-27: the module already stood on its socket while the landing played, so nothing was seen to come down.
describe("AFC module landing (3D)", () => {
  it("draws every module on its socket only once it has touched down, exactly as a rebuild would", () => {
    for (const techId of [...AFC_MODULE_FAMILY_TECH_IDS, "no-such-tech"]) {
      const scene = new Scene();
      const group = createAfcOverlayGroup(scene, 2);
      group.addAfc(10, 20, 0, 5, 5, [techId]);
      group.commit();
      const seated = drawn(scene);

      let landing = true;
      group.setLandingCheck((x, y, id) => landing && x === 5 && y === 5 && id === techId);
      group.clear();
      group.addAfc(10, 20, 0, 5, 5, [techId]);
      group.commit();
      group.settleLanded();
      expect(drawn(scene), techId).toBeLessThan(seated);
      expect(group.attachmentFor(5, 5, techId)).toBeDefined();

      landing = false;
      group.settleLanded();
      group.settleLanded();
      expect(drawn(scene), techId).toBe(seated);
      group.dispose();
    }
  });

  it("keeps the other modules on their own sockets while one is in the air", () => {
    const scene = new Scene();
    const group = createAfcOverlayGroup(scene, 2);
    group.addAfc(0, 0, 0, 5, 5, ["trade", "masonry"]);
    const before = group.attachmentFor(5, 5, "masonry");
    group.setLandingCheck((_x, _y, id) => id === "trade");
    group.clear();
    group.addAfc(0, 0, 0, 5, 5, ["trade", "masonry"]);
    expect(group.attachmentFor(5, 5, "masonry")).toEqual(before);
    group.dispose();
  });

  it("brings the module's own model down, then hands over at touchdown and cleans up", () => {
    const layer = createAfcModuleDeliveryFxLayer(new Scene());
    layer.spawn(3, 4, 1, 1_000, { techId: "masonry", yaw: 0.5, worldX: 5, worldY: 6 });
    const container = layer.group.children[0]!.children.find((child) => child instanceof Scene)!;
    expect(drawn(container)).toBeGreaterThan(0);
    const at = (age: number): void => layer.update(1_000 + age);

    at(AFC_MODULE_LEAD_MS - 1);
    expect(container.visible).toBe(false);
    at(AFC_MODULE_LEAD_MS + 100);
    expect(container.visible).toBe(true);
    const high = container.position.y;
    at(AFC_MODULE_TOUCHDOWN_MS - 100);
    expect(container.position.y).toBeLessThan(high);
    expect(layer.isLanding(5, 6, "masonry", 1_000 + AFC_MODULE_TOUCHDOWN_MS - 1)).toBe(true);
    expect(layer.isLanding(5, 6, "trade", 1_000)).toBe(false);

    at(AFC_MODULE_TOUCHDOWN_MS);
    expect(container.visible).toBe(false);
    expect(layer.isLanding(5, 6, "masonry", 1_000 + AFC_MODULE_TOUCHDOWN_MS)).toBe(false);
    at(60_000);
    expect(layer.group.children).toHaveLength(0);
    layer.dispose();
  });
});
