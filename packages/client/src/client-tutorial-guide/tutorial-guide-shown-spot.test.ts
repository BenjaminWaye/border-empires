import { WORLD_WIDTH } from "@border-empires/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { guideShownSpot, resetGuideShownSpotForTests } from "./tutorial-guide-shown-spot.js";

describe("the spot a Show button moved the map to", () => {
  beforeEach(resetGuideShownSpotForTests);

  it("is where the camera jumped, until the player moves on", () => {
    expect(guideShownSpot({ x: 10, y: 10 })).toBeUndefined();
    expect(guideShownSpot({ x: 40, y: 12 })).toEqual({ x: 40, y: 12 });
    expect(guideShownSpot({ x: 40, y: 12 })).toEqual({ x: 40, y: 12 });
    expect(guideShownSpot({ x: 41, y: 12 })).toBeUndefined();
  });

  it("is not a drag, nor a step across the edge of the world", () => {
    guideShownSpot({ x: 0, y: 10 });
    expect(guideShownSpot({ x: 3, y: 10 })).toBeUndefined();
    guideShownSpot({ x: 0, y: 10 });
    expect(guideShownSpot({ x: WORLD_WIDTH - 1, y: 10 })).toBeUndefined();
  });
});
