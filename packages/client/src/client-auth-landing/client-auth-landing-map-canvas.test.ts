// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { landingTileSize, startLandingMapCanvas } from "./client-auth-landing-map-canvas.js";

const fakeCanvas = (): HTMLCanvasElement => {
  const ctx = { fillRect: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), globalAlpha: 1, fillStyle: "", strokeStyle: "", lineWidth: 1 };
  return { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
};

// Code review 2026-12-06 (PR #3187): the backdrop kept a full-screen canvas and a timer for the whole game.
describe("landing map canvas lifecycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("draws only while active and frees the canvas when stopped", () => {
    const canvas = fakeCanvas();
    const backdrop = startLandingMapCanvas({ canvas, reducedMotion: false, seed: 1 });
    expect(canvas.width).toBe(0);
    backdrop.setActive(true);
    expect(canvas.width).toBeGreaterThan(0);
    backdrop.setActive(false);
    expect(canvas.width).toBe(0);
    expect(canvas.height).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores height-only resizes (mobile URL bar, soft keyboard) instead of drawing a new world", () => {
    const canvas = fakeCanvas();
    const backdrop = startLandingMapCanvas({ canvas, reducedMotion: true, seed: 1 });
    backdrop.setActive(true);
    const height = canvas.height;
    Object.defineProperty(window, "innerHeight", { configurable: true, value: window.innerHeight - 120 });
    window.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(500);
    expect(canvas.height).toBe(height);
    backdrop.stop();
  });
});

describe("landingTileSize", () => {
  it("keeps the base size on phones and grows tiles so a 4K screen stays under the tile cap", () => {
    expect(landingTileSize(780, 1688, 28)).toBe(28);
    const tile = landingTileSize(3840 * 2, 2160 * 2, 44);
    expect(Math.ceil((3840 * 2) / tile) * Math.ceil((2160 * 2) / tile)).toBeLessThanOrEqual(2600);
  });
});
