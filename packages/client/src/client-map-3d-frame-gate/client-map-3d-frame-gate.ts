// Frame pacing for the true-3D map: about 60 frames a second while the view
// moves, about 30 once it has been still for a moment.
//
// Why: the WebGL renderLoop (client-map-3d.ts) used to draw on every
// requestAnimationFrame tick -- 144 or 240 full frames a second on a
// high-refresh monitor, even with the camera parked -- and the 2D HUD loop
// over it ran up to 125 a second. On integrated laptop graphics that kept the
// GPU flat out for nothing. Nothing in the 3D scene needs more than 60 to look
// smooth, and a parked view only has ambient motion (water, fog drift,
// pulses), which reads fine at 30.
//
// Even pacing: the gate draws every Nth display refresh, never on a fixed
// millisecond schedule. A 16.7ms schedule rounded to a 144Hz display's 6.9ms
// refreshes alternates 21ms and 14ms gaps, and a pan judders. N is the largest
// whole number of refreshes that still reaches the target rate: 144Hz draws
// every 2nd refresh (72fps), 240Hz every 4th (60), 90Hz every one (90).
//
// One gate for both loops: the HUD draws its icons over the WebGL canvas from
// the camera, so it must draw on exactly the frames the terrain draws or the
// icons jump ahead of the land during a pan. Browsers run every rAF callback of
// a frame with the same frame time (document.timeline.currentTime), so the
// first loop to ask decides and the second gets the same answer.

import { createCameraInputsChangeCheck, type CameraInputsState, type CameraSceneOrigin } from "../client-map-3d-camera-inputs/client-map-3d-camera-inputs.js";

/** Target rate while the camera, hover or selection changes. */
export const MOVING_FPS = 60;
/** Target rate once nothing has changed for STILL_AFTER_MS. */
export const STILL_FPS = 30;
/** How long the view must be unchanged before dropping to STILL_FPS. */
export const STILL_AFTER_MS = 600;
// Refresh intervals measured from frame times jitter slightly; this much
// slack keeps a 120Hz display measured at 118Hz on "every 2nd refresh".
const REFRESH_RATIO_SLACK = 0.1;
// The refresh interval is the shortest gap among the last few frames: a
// dropped frame (a long gap) never makes the display look slower than it is,
// and a move to a slower monitor shows up within this many frames.
const REFRESH_WINDOW = 30;

/** The current frame's shared time, or undefined where the browser has no frame clock. */
export type FrameClock = () => number | undefined;

export const animationFrameClock: FrameClock = () => {
  const timelineTime = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof timelineTime === "number" ? timelineTime : undefined;
};

/** How many display refreshes apart draws go to reach at least targetFps, evenly spaced. */
export const refreshesPerDraw = (refreshIntervalMs: number, targetFps: number): number =>
  Math.max(1, Math.floor(1000 / refreshIntervalMs / targetFps + REFRESH_RATIO_SLACK));

export type FrameGate = {
  /** Whether this frame should draw. Asking twice in one frame gives the same answer. */
  due: () => boolean;
  /**
   * Reports whether the view changed since the last call (true = moving).
   * Without a probe the gate treats the view as moving. Returns a release that
   * clears the probe only if it is still the one installed.
   */
  setActivityProbe: (probe: () => boolean) => () => void;
};

export const createFrameGate = (clock: FrameClock = animationFrameClock): FrameGate => {
  let probe: (() => boolean) | undefined;
  let decidedAt = Number.NaN;
  let decision = true;
  let lastActivityAt = Number.NEGATIVE_INFINITY;
  let lastDrawAt = Number.NEGATIVE_INFINITY;
  const gaps: number[] = [];

  const refreshIntervalMs = (): number | undefined => (gaps.length === 0 ? undefined : Math.min(...gaps));

  const decide = (now: number): boolean => {
    if (!probe || probe()) lastActivityAt = now;
    const moving = now - lastActivityAt <= STILL_AFTER_MS;
    const refresh = refreshIntervalMs();
    // Until a refresh interval has been seen, draw every frame.
    if (refresh === undefined) return true;
    const refreshesSinceDraw = Math.round((now - lastDrawAt) / refresh);
    return refreshesSinceDraw >= refreshesPerDraw(refresh, moving ? MOVING_FPS : STILL_FPS);
  };

  return {
    due: () => {
      const now = clock();
      // No shared frame clock: the two loops could not agree on a frame, so
      // pacing one would starve the other. Draw every frame, as before.
      if (now === undefined) return true;
      if (now === decidedAt) return decision;
      if (Number.isFinite(decidedAt) && now > decidedAt) {
        gaps.push(now - decidedAt);
        if (gaps.length > REFRESH_WINDOW) gaps.shift();
      }
      decidedAt = now;
      decision = decide(now);
      if (decision) lastDrawAt = now;
      return decision;
    },
    setActivityProbe: (next) => {
      probe = next;
      return () => {
        if (probe === next) probe = undefined;
      };
    }
  };
};

type TilePoint = { readonly x: number; readonly y: number } | undefined;
export type MapActivityState = CameraInputsState & { readonly hover: TilePoint; readonly selected: TilePoint };

/**
 * The 3D map's activity probe: moving while the camera (pan, drag, zoom,
 * resize) or the hovered or selected tile changes. Hover covers the mouse
 * moving over the map, so pointing at things stays at the moving rate.
 */
export const createMapActivityProbe = (
  state: MapActivityState,
  canvas: { readonly width: number; readonly height: number },
  sceneOrigin: CameraSceneOrigin
): (() => boolean) => {
  const cameraChanged = createCameraInputsChangeCheck();
  let hoverX: number | undefined, hoverY: number | undefined, selectedX: number | undefined, selectedY: number | undefined;
  return () => {
    const camera = cameraChanged(state, canvas.width, canvas.height, sceneOrigin);
    const { hover, selected } = state;
    const pointer = hover?.x !== hoverX || hover?.y !== hoverY || selected?.x !== selectedX || selected?.y !== selectedY;
    hoverX = hover?.x; hoverY = hover?.y; selectedX = selected?.x; selectedY = selected?.y;
    return camera || pointer;
  };
};

/** The gate the 3D renderLoop and the HUD draw loop share. */
export const true3DFrameGate = createFrameGate();
