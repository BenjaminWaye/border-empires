// Zooming the Sector Map glides instead of jumping (owner, 2026-12-05: "make
// this AAA"). The markers are drawn once for where the zoom ends, and a CSS
// transform carries them from where they were; the sky is drawn at each step
// on the way. Both use one eased view per frame, so the markers stay on their
// stars the whole way. A drag or the wheel stops a glide where it is.
import type { SectorMapView } from "./client-sector-map-clusters.js";
import { skyPixelsPerUnit } from "./client-sector-map-sky.js";

export const GLIDE_MS = 320;

const easeOutCubic = (t: number): number => 1 - (1 - t) ** 3;

/** The view `t` (0–1) of the way from `from` to `to`: zoom geometrically, so each step feels the same. */
export const viewBetween = (from: SectorMapView, to: SectorMapView, t: number): SectorMapView => ({
  zoom: from.zoom * (to.zoom / from.zoom) ** t,
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t
});

/**
 * The transform (about the box's centre) that moves markers drawn for `to` to where `shown` puts them: a
 * point p drawn at centre + (g − to)·s_to belongs at centre + (g − shown)·s.
 */
export const glideTransform = (to: SectorMapView, shown: SectorMapView, boxPx: number): string => {
  const scale = skyPixelsPerUnit(shown, boxPx);
  const k = scale / skyPixelsPerUnit(to, boxPx);
  return `translate(${(to.x - shown.x) * scale}px, ${(to.y - shown.y) * scale}px) scale(${k})`;
};

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type Glide = {
  /** Glides from `from` to `to` (already the host's view and drawn); `drawSky` draws one step's sky now. */
  start: (from: SectorMapView, to: SectorMapView, boxPx: number, drawSky: (view: SectorMapView) => void) => void;
  stop: () => void;
};

/** One per map render: `frame` is the element holding the markers. */
export const createGlide = (frame: HTMLElement): Glide => {
  let pending = 0;
  const stop = (): void => {
    if (pending) cancelAnimationFrame(pending);
    pending = 0;
    frame.style.transform = "";
  };
  return {
    stop,
    start: (from, to, boxPx, drawSky) => {
      stop();
      if (prefersReducedMotion() || typeof requestAnimationFrame !== "function" || boxPx <= 0 || from.zoom <= 0) return;
      const began = performance.now();
      const step = (now: number): void => {
        // The map was redrawn mid-glide: its new render owns the shared sky, so draw nothing more.
        if (!frame.isConnected) {
          pending = 0;
          return;
        }
        // A frame's time can be a little before the glide began: never step backwards.
        const t = Math.min(1, Math.max(0, (now - began) / GLIDE_MS));
        const shown = viewBetween(from, to, easeOutCubic(t));
        frame.style.transform = t < 1 ? glideTransform(to, shown, boxPx) : "";
        drawSky(shown);
        pending = t < 1 ? requestAnimationFrame(step) : 0;
      };
      step(began);
    }
  };
};
