// @vitest-environment happy-dom
// Owner 2026-12-09: a flag's order targets get their own marks (red diamonds and a path from the flag) in
// both renderers. Map overlays must match between the 2D canvas and true 3D (AGENTS.md).
import { describe, expect, it, vi } from "vitest";
import { InstancedMesh, Scene } from "three";
import type { Tile } from "../client-types.js";
import { createMapGuideOverlay } from "../client-map-3d-map-guide-overlay.js";
import { drawMapGuideOverlays } from "../client-house-charges/client-map-guide-overlays-2d.js";
import { ORDER_PATH_COLOR, ORDER_TARGET_COLOR, orderMarks } from "./client-muster-order-marks.js";

const stateWithMarks = () => {
  const tiles = new Map<string, Tile>();
  tiles.set("40,40", { x: 40, y: 40, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", muster: { ownerId: "me", amount: 50, mode: "ADVANCE", updatedAt: 0 } } as Tile);
  return {
    onboardingHighlightTiles: [] as Array<{ x: number; y: number }>,
    houseCharges: undefined,
    houseChargeFocusId: undefined,
    tiles,
    me: "me",
    orderPreview: { from: { x: 40, y: 40 }, tiles: [{ x: 46, y: 40 }, { x: 46, y: 41 }, { x: 47, y: 40 }] }
  };
};

describe("order marks renderer parity", () => {
  it("draws the same targets and path dots in 2D and true 3D", () => {
    const state = stateWithMarks();
    const marks = orderMarks(state, 0);
    expect(marks.targets).toHaveLength(3);
    expect(marks.pathDots.length).toBeGreaterThan(0);

    const fills: string[] = [];
    let arcs = 0;
    const context = {
      save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), stroke: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), closePath: vi.fn(), rect: vi.fn(), clip: vi.fn(), fillRect: vi.fn(),
      globalAlpha: 1, strokeStyle: "", fillStyle: "", lineWidth: 1,
      arc() { if (this.fillStyle === ORDER_PATH_COLOR) arcs += 1; },
      fill() { fills.push(this.fillStyle); }
    };
    drawMapGuideOverlays(state as unknown as Parameters<typeof drawMapGuideOverlays>[0], { ctx: context as unknown as CanvasRenderingContext2D, worldToScreen: (x, y) => ({ sx: x, sy: y }), size: 10, halfW: 0, halfH: 0, nowMs: 0 });
    expect(arcs).toBe(marks.pathDots.length);
    expect(fills).toContain(ORDER_TARGET_COLOR);
    // Path under the diamonds.
    expect(fills.indexOf(ORDER_PATH_COLOR)).toBeLessThan(fills.indexOf(ORDER_TARGET_COLOR));

    const scene = new Scene();
    const overlay = createMapGuideOverlay(scene);
    overlay.sync(state as unknown as Parameters<typeof overlay.sync>[0], (x, y) => ({ sceneX: x, sceneZ: y, surfaceY: 0 }), 0);
    const mesh = (name: string) => scene.children.find((child): child is InstancedMesh => child instanceof InstancedMesh && child.name === name)!;
    expect(mesh("order-target").count).toBe(marks.targets.length);
    expect(mesh("order-target-shadow").count).toBe(marks.targets.length);
    expect(mesh("order-path").count).toBe(marks.pathDots.length);
    expect(mesh("order-path").renderOrder).toBeLessThan(mesh("order-target").renderOrder);
    overlay.dispose();
  });
});
