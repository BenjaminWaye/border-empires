import { prefersReducedFxMotion } from "../client-fx-physics/fx-script.js";
import { WORLDBREAKER_IMPACT_SEC } from "./worldbreaker-shot-timeline.js";

// The whole screen flickers as a Worldbreaker Shot lands (owner ask
// 2026-12-23): a white-hot flash at impact, then weaker ones dying away. Every
// player gets it, wherever they are looking. It is one page overlay, so it
// covers the map in both renderers and the HUD.
//
// Photosensitivity: this overlay stays at two flashes in any one second, below
// the three WCAG 2.3.1 allows, to leave room for the blast's own flash on the
// map at impact. With reduced motion it is a single soft fade.

/** Flash starts (ms after impact) and peak opacities. */
export const FLICKER_FLASHES: ReadonlyArray<{ readonly atMs: number; readonly peak: number }> = [
  { atMs: 0, peak: 0.8 },
  { atMs: 510, peak: 0.5 },
  { atMs: 1_020, peak: 0.36 },
  { atMs: 1_530, peak: 0.24 },
  { atMs: 2_040, peak: 0.14 }
];
const RISE_MS = 50;
const FALL_MS = 300;
export const FLICKER_TOTAL_MS = FLICKER_FLASHES[FLICKER_FLASHES.length - 1]!.atMs + RISE_MS + FALL_MS;
const REDUCED_PEAK = 0.25;

/** Opacity keyframes for the whole flicker, starting at impact. */
export const screenFlickerKeyframes = (reducedMotion: boolean): Keyframe[] => {
  if (reducedMotion) return [{ offset: 0, opacity: 0 }, { offset: 0.3, opacity: REDUCED_PEAK }, { offset: 1, opacity: 0 }];
  const frames: Keyframe[] = [];
  for (const { atMs, peak } of FLICKER_FLASHES) {
    frames.push(
      { offset: atMs / FLICKER_TOTAL_MS, opacity: 0 },
      { offset: (atMs + RISE_MS) / FLICKER_TOTAL_MS, opacity: peak },
      { offset: (atMs + RISE_MS + FALL_MS) / FLICKER_TOTAL_MS, opacity: 0 }
    );
  }
  return frames;
};

const OVERLAY_ID = "worldbreaker-screen-flicker";

/** Queues the flicker for the moment the shell lands. Call as the shot is announced; no-op where Web Animations are missing. */
export const playWorldbreakerScreenFlicker = (reducedMotion: boolean = prefersReducedFxMotion()): void => {
  if (typeof document === "undefined") return;
  const overlay = document.createElement("div");
  if (typeof overlay.animate !== "function") return;
  document.getElementById(OVERLAY_ID)?.remove();
  overlay.id = OVERLAY_ID;
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = "position:fixed;inset:0;z-index:10001;pointer-events:none;opacity:0;background:#fff0dc;";
  document.body.appendChild(overlay);
  const animation = overlay.animate(screenFlickerKeyframes(reducedMotion), {
    delay: WORLDBREAKER_IMPACT_SEC * 1000,
    duration: FLICKER_TOTAL_MS,
    easing: "linear"
  });
  const remove = (): void => overlay.remove();
  animation.onfinish = remove;
  animation.oncancel = remove;
};
