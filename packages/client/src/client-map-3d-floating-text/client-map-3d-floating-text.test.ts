import { Scene, Sprite, SpriteMaterial } from "three";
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

  // Regression: the sprite was a fixed 3.2 x 1.0, so a wide label squashed into it (or clipped off its canvas).
  it("keeps the badge's proportions, so a long label is not squashed", () => {
    const { canvases } = stubCanvasDocument();
    vi.spyOn(performance, "now").mockReturnValue(0);
    const scene = new Scene();
    const layer = createFloatingTextLayer(scene);
    layer.spawn(0, 0, 0, "+1,250 manpower", "#7fe08a");
    layer.update(2_000);
    const sprite = scene.children[0] as Sprite;
    const canvas = canvases[0]!;
    expect(sprite.scale.x / sprite.scale.y).toBeCloseTo(canvas.width / canvas.height);
  });
});
