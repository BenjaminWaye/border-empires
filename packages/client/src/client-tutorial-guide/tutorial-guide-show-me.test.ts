// First-15 playtest round 3 (pt-oldphone): "Show me" centred the marked tile under the guide card on a phone, three
// times; the card folded only when it covered the exact screen centre.
import { describe, expect, it } from "vitest";
import { guideShowMeOutcome } from "./tutorial-guide-show-me.js";

const W = 375;
const H = 812;
const TILE_PX = 32;
/** A flat 2D projection with the camera centred on `cam`. */
const flat = (cam: { x: number; y: number }) => (x: number, y: number) => ({ x: (x - cam.x) * TILE_PX + W / 2, y: (y - cam.y) * TILE_PX + H / 2 });
const target = { x: 100, y: 100 };

describe("guideShowMeOutcome", () => {
  it("pans a target under the card into the free strip above it", () => {
    const card = { left: 16, top: 300, right: 360, bottom: 700 };
    const outcome = guideShowMeOutcome(target, flat(target), card, W, H);
    expect(outcome).toEqual({ pan: { x: 100, y: 108 } });
    // After the pan the target is clear of the card.
    const after = flat({ x: 100, y: 108 })(target.x, target.y);
    expect(after.y + 28).toBeLessThanOrEqual(card.top);
  });

  it("catches a card that covers the target but not the exact screen centre", () => {
    // The card's top edge sits 10px below the middle: the old centre check let it cover most of the ring.
    const card = { left: 16, top: H / 2 + 10, right: 360, bottom: 790 };
    expect(guideShowMeOutcome(target, flat(target), card, W, H)).toEqual({ pan: expect.any(Object) });
  });

  it("leaves a clear target alone, and folds when no strip has room", () => {
    expect(guideShowMeOutcome(target, flat(target), { left: 16, top: 600, right: 200, bottom: 790 }, W, H)).toBeUndefined();
    expect(guideShowMeOutcome(target, flat(target), { left: 0, top: 20, right: W, bottom: H - 20 }, W, H)).toBe("fold");
  });

  it("works with a turned camera (true-3D): pans along the screen, not the world axes", () => {
    // World x runs down the screen and world y runs left.
    const turned = (cam: { x: number; y: number }) => (x: number, y: number) => ({ x: -(y - cam.y) * TILE_PX + W / 2, y: (x - cam.x) * TILE_PX + H / 2 });
    const card = { left: 16, top: 300, right: 360, bottom: 700 };
    const outcome = guideShowMeOutcome(target, turned(target), card, W, H);
    expect(outcome).not.toBe("fold");
    const pan = (outcome as { pan: { x: number; y: number } }).pan;
    const after = turned(pan)(target.x, target.y);
    expect(after.y + 28).toBeLessThanOrEqual(card.top);
  });
});
