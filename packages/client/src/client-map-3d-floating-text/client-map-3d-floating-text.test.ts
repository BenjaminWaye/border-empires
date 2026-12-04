import { Scene, Sprite, SpriteMaterial, SRGBColorSpace } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubBadgeCanvasDocument as stubCanvasDocument } from "../client-map-fx-badge/client-map-fx-badge.test-helpers.js";
import { createFloatingTextLayer } from "./client-map-3d-floating-text.js";

describe("createFloatingTextLayer", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keeps negative population text readable, then removes it after the fade", () => {
    stubCanvasDocument();
    vi.spyOn(performance, "now").mockReturnValue(1_000);
    const scene = new Scene();
    const layer = createFloatingTextLayer(scene);

    layer.spawn(4, 5, 1, "-657 pop");

    expect(scene.children).toHaveLength(1);
    expect(scene.children[0]).toBeInstanceOf(Sprite);

    layer.update(2_600);
    const visibleSprite = scene.children[0] as Sprite;
    const visibleMaterial = visibleSprite.material as SpriteMaterial;
    expect(visibleMaterial.opacity).toBe(1);
    expect(visibleSprite.position.y).toBeGreaterThan(3.2);

    layer.update(5_500);

    expect(scene.children).toHaveLength(0);
  });

  // Regression: the label was a fixed 512px canvas on a fixed 3.2-wide sprite, so "+1,250 manpower" ran off
  // its edges. The sprite must widen with the label and keep the canvas's proportions.
  it("widens the sprite for a longer label instead of clipping it", () => {
    const { canvases } = stubCanvasDocument();
    vi.spyOn(performance, "now").mockReturnValue(0);
    const scene = new Scene();
    const layer = createFloatingTextLayer(scene);
    layer.spawn(0, 0, 0, "+5 pop", "#7fe08a");
    layer.spawn(0, 0, 0, "+1,250 manpower", "#7fe08a");
    layer.update(2_000);
    const [short, long] = scene.children as Sprite[];
    expect(long!.scale.x).toBeGreaterThan(short!.scale.x * 1.5);
    expect(long!.scale.x / long!.scale.y).toBeCloseTo(canvases[1]!.width / canvases[1]!.height);
  });

  // The dark pill only stays dark if the renderer reads the canvas as sRGB.
  it("tags the badge texture as sRGB", () => {
    stubCanvasDocument();
    const scene = new Scene();
    createFloatingTextLayer(scene).spawn(0, 0, 0, "+50 manpower", "#7fe08a");
    expect((scene.children[0] as Sprite).material.map?.colorSpace).toBe(SRGBColorSpace);
  });
});
