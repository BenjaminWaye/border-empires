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

  // Review of PR 3417: a town five tiles off is shown too, and shift with an arrow key shows nothing.
  it("is a near spot a Show button centred, but not a drag as far nor an arrow key's step", () => {
    guideShownSpot({ x: 10, y: 10, subX: 0.2, subY: 0 });
    expect(guideShownSpot({ x: 14, y: 13, subX: 0, subY: 0 })).toEqual({ x: 14, y: 13 });
    expect(guideShownSpot({ x: 24, y: 20, subX: 0.3, subY: 0.1 })).toBeUndefined();
    expect(guideShownSpot({ x: 32, y: 20, subX: 0, subY: 0 })).toBeUndefined();
  });

  it("is not a drag, nor a step across the edge of the world", () => {
    guideShownSpot({ x: 0, y: 10 });
    expect(guideShownSpot({ x: 3, y: 10 })).toBeUndefined();
    guideShownSpot({ x: 0, y: 10 });
    expect(guideShownSpot({ x: WORLD_WIDTH - 1, y: 10 })).toBeUndefined();
  });
});
