import { WORLDBREAKER_SHAKE_TOTAL_MS, worldbreakerShakeIntensity, worldbreakerShakeOffset } from "./worldbreaker-shot-timeline.js";

// 2D twin of client-map-3d-camera-shake-fx.ts: when a Worldbreaker Shot is
// announced the 2D map canvas itself shakes along the shot's timeline
// (worldbreaker-shot-timeline.ts). Played as a Web Animation sampled from the
// shared curve, so it ends on its own and never leaves a transform behind,
// even if the player switches renderer mid-shake. The canvas is scaled up a
// little while it moves so its edges never show.

const PEAK_PX = 16;
const SAMPLE_MS = 40;
const EDGE_COVER_SCALE = 0.04;

type Animatable = Pick<HTMLElement, "animate">;

/** Keyframes for the whole shake, `offsetMs` into it (a frame or two late is normal). */
export const worldShake2DKeyframes = (offsetMs: number): Keyframe[] => {
  const frames: Keyframe[] = [];
  const span = WORLDBREAKER_SHAKE_TOTAL_MS - offsetMs;
  if (span <= 0) return frames;
  for (let at = offsetMs; at <= WORLDBREAKER_SHAKE_TOTAL_MS; at += SAMPLE_MS) {
    const offset = worldbreakerShakeOffset(at);
    const scale = 1 + EDGE_COVER_SCALE * Math.min(1, worldbreakerShakeIntensity(at) * 3);
    frames.push({
      offset: (at - offsetMs) / span,
      transform: `translate(${(offset.x * PEAK_PX).toFixed(2)}px, ${(offset.z * PEAK_PX).toFixed(2)}px) scale(${scale.toFixed(4)})`
    });
  }
  const last = frames[frames.length - 1];
  if (!last || last.offset !== 1) frames.push({ offset: 1, transform: "translate(0px, 0px) scale(1)" });
  return frames;
};

/** Starts the shake on `canvas`, `offsetMs` into the shot. No-op where Web Animations are missing. */
export const playWorldShake2D = (canvas: Animatable, offsetMs = 0): void => {
  if (typeof canvas.animate !== "function") return;
  const frames = worldShake2DKeyframes(Math.max(0, offsetMs));
  if (frames.length < 2) return;
  canvas.animate(frames, { duration: WORLDBREAKER_SHAKE_TOTAL_MS - Math.max(0, offsetMs), easing: "linear" });
};
