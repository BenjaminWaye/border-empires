// The tile a "Show" button just moved the map to, so the guide card keeps off it like its own marked tiles. Fast
// playtest run 8: a town from the survey report, then one from a House Charge, landed under the card, and the
// card grew back over it while it was being tapped (pt-oldphone, pt-explorer).
//
// Every Show button centres the camera at once, so a jump between two frames is one: no button has to say so.
import { wrappedChebyshevDistance } from "@border-empires/shared";

type Point = { x: number; y: number };

/** More than a drag or a key press moves the camera in one frame. */
const JUMP_TILES = 6;

let last: Point | undefined;
let spot: Point | undefined;

/** Every frame, with the camera's centre tile: the spot shown, until the player moves the map on. */
export const guideShownSpot = (camera: Point): Point | undefined => {
  if (last && (last.x !== camera.x || last.y !== camera.y)) {
    spot = wrappedChebyshevDistance(last.x, last.y, camera.x, camera.y) > JUMP_TILES ? { ...camera } : undefined;
  }
  last = { ...camera };
  return spot;
};

/** Test-only. */
export const resetGuideShownSpotForTests = (): void => {
  last = undefined;
  spot = undefined;
};
