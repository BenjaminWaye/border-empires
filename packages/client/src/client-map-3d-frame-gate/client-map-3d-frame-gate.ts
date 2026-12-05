// Frame pacing for the true-3D map: 60 frames a second while the view moves,
// 30 once it has been still for a moment.
//
// Why: the WebGL renderLoop (client-map-3d.ts) used to draw on every
// requestAnimationFrame tick -- 144 or 240 full frames a second on a
// high-refresh monitor, even with the camera parked -- and the 2D HUD loop
// over it ran up to 125 a second. On integrated laptop graphics that kept the
// GPU flat out for nothing. Nothing in the 3D scene needs more than 60 to look
// smooth, and a parked view only has ambient motion (water, fog drift,
// pulses), which reads fine at 30.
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
// rAF frame times jitter by a fraction of a millisecond around vsync; without
// slack a 60Hz display would miss every other due time and halve the rate.
const DUE_SLACK_MS = 2;

export type FrameClock = () => number;

/** The current frame's time: shared by every rAF callback in one frame. */
export const animationFrameClock: FrameClock = () => {
  const timelineTime = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof timelineTime === "number" ? timelineTime : performance.now();
};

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
  let nextDueAt = Number.NEGATIVE_INFINITY;

  const decide = (now: number): boolean => {
    const wasStill = now - lastActivityAt > STILL_AFTER_MS;
    if (!probe || probe()) lastActivityAt = now;
    const moving = now - lastActivityAt <= STILL_AFTER_MS;
    const interval = 1000 / (moving ? MOVING_FPS : STILL_FPS);
    // Waking from still: answer the first movement at the moving rate rather
    // than waiting out the rest of a 30fps interval.
    if (moving && wasStill) nextDueAt = Math.min(nextDueAt, lastDrawAt + interval);
    if (now < nextDueAt - DUE_SLACK_MS) return false;
    // Keep a steady cadence from the due time; after a long gap (a stalled or
    // hidden tab) restart from now instead of drawing a burst to catch up.
    nextDueAt = nextDueAt + interval < now ? now + interval : nextDueAt + interval;
    lastDrawAt = now;
    return true;
  };

  return {
    due: () => {
      const now = clock();
      if (now === decidedAt) return decision;
      decidedAt = now;
      decision = decide(now);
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
