// The tile a "Show" button just moved the map to, so the guide card keeps off it like its own marked tiles. Fast
// playtest run 8: a town from the survey report, then one from a House Charge, landed under the card, and the
// card grew back over it while it was being tapped (pt-oldphone, pt-explorer).
//
// Every Show button centres the camera on a tile at once, so no button has to say so: the camera jumps between two
// frames and lands exactly centred. A drag leaves it part-way across a tile; an arrow key moves it along one axis.
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

type Point = { x: number; y: number };
/** The camera's centre tile, and how far across it the camera is (unset: exactly centred). */
type GuideCamera = Point & { subX?: number; subY?: number };

/** Shift and an arrow key move this far along one axis in one frame (client-map-input.ts). */
const KEY_STEP_TILES = 8;

const gap = (from: number, to: number, size: number): number => Math.min(Math.abs(to - from), size - Math.abs(to - from));

const isShowJump = (from: Point, to: GuideCamera): boolean => {
  const dx = gap(from.x, to.x, WORLD_WIDTH);
  const dy = gap(from.y, to.y, WORLD_HEIGHT);
  if (to.subX || to.subY) return false;
  return Math.max(dx, dy) > KEY_STEP_TILES || (dx > 0 && dy > 0 && Math.max(dx, dy) > 1);
};

let last: Point | undefined;
let spot: Point | undefined;

/** Every frame, with the camera's centre tile: the spot shown, until the player moves the map on. */
export const guideShownSpot = (camera: GuideCamera): Point | undefined => {
  if (last && (last.x !== camera.x || last.y !== camera.y)) {
    spot = isShowJump(last, camera) ? { x: camera.x, y: camera.y } : undefined;
  }
  last = { x: camera.x, y: camera.y };
  return spot;
};

/** Test-only. */
export const resetGuideShownSpotForTests = (): void => {
  last = undefined;
  spot = undefined;
};
