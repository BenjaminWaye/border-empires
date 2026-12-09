// @vitest-environment happy-dom
// On a phone the Orders panel takes the bottom half of the screen: centring the flag put it on the panel's
// top edge, with half its marks under the panel.
import { afterEach, describe, expect, it } from "vitest";
import { phonePanelShiftTiles } from "./client-muster-orders-flow.js";

const setViewport = (width: number, height: number): void => {
  Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
};

describe("Orders panel camera", () => {
  afterEach(() => setViewport(1024, 768));

  it("centres the flag in the free top half of a phone screen", () => {
    setViewport(375, 740);
    // 740 px * 0.25 / 22 px per tile ≈ 8 tiles: the flag shows a quarter of the screen up from the middle.
    expect(phonePanelShiftTiles(22)).toBe(8);
  });

  it("leaves the flag centred on a wider screen, where the panel sits in the corner", () => {
    setViewport(1440, 900);
    expect(phonePanelShiftTiles(22)).toBe(0);
  });
});
