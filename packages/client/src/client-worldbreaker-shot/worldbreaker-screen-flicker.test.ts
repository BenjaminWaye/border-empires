// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORLDBREAKER_IMPACT_SEC } from "./worldbreaker-shot-timeline.js";
import { FLICKER_FLASHES, FLICKER_TOTAL_MS, playWorldbreakerScreenFlicker, screenFlickerKeyframes } from "./worldbreaker-screen-flicker.js";

const overlay = (): HTMLElement | null => document.getElementById("worldbreaker-screen-flicker");
const original = HTMLElement.prototype.animate;

afterEach(() => {
  HTMLElement.prototype.animate = original;
  document.body.innerHTML = "";
});

describe("Worldbreaker Shot screen flicker", () => {
  it("never flashes more than three times in any one second", () => {
    for (const { atMs } of FLICKER_FLASHES) {
      expect(FLICKER_FLASHES.filter((flash) => flash.atMs >= atMs && flash.atMs < atMs + 1_000).length).toBeLessThanOrEqual(3);
    }
  });

  it("dies away to nothing, with keyframes in order", () => {
    const frames = screenFlickerKeyframes(false);
    const offsets = frames.map((frame) => frame.offset as number);
    expect(offsets).toEqual([...offsets].sort((a, b) => a - b));
    expect(offsets[0]).toBe(0);
    expect(frames[frames.length - 1]).toEqual({ offset: 1, opacity: 0 });
  });

  it("is a single soft fade under reduced motion", () => {
    expect(screenFlickerKeyframes(true).filter((frame) => Number(frame.opacity) > 0)).toHaveLength(1);
  });

  it("covers the screen without blocking input, starts at impact and removes itself", () => {
    const animation = {} as Animation;
    const animate = vi.fn((_frames: unknown, _options: unknown) => animation);
    HTMLElement.prototype.animate = animate as never;
    playWorldbreakerScreenFlicker(false);
    expect(overlay()?.style.pointerEvents).toBe("none");
    expect(animate.mock.calls[0]?.[1]).toMatchObject({ delay: WORLDBREAKER_IMPACT_SEC * 1000, duration: FLICKER_TOTAL_MS });
    animation.onfinish?.({} as never);
    expect(overlay()).toBeNull();
  });
});
