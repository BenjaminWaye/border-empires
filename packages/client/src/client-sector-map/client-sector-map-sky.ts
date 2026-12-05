// The space behind the Sector Map (owner direction 2026-12-04): the whole
// screen is space, with the galaxy's stars drawn where the map's markers
// expect them. Zoomed in, the player is among the stars; zoomed out, the
// stars form the galaxy's disc. The markers (open sectors, clusters, the
// player's own sectors) stay in the DOM layer above, so they keep their
// keyboard access; this canvas only draws.
//
// Both renderers share this file's geometry: the map's square box (boxPx
// wide) is centred on the screen, and a galaxy point lands where
// projectToBox puts it in that box. The true-3D sky
// (client-sector-map-sky-3d.ts) is used where WebGL starts; otherwise the 2D
// canvas sky below draws the same stars, so no device is left without a map.
import { galaxyStarPoint } from "@border-empires/shared";

import { SECTOR_MAP_RIM_PERCENT, type SectorMapView } from "./client-sector-map-clusters.js";

export type SkyFrame = {
  view: SectorMapView;
  /** The map box's width in pixels (it is square and centred on the canvas). */
  boxPx: number;
  free: readonly number[];
  held: readonly number[];
};

export type SectorMapSky = {
  canvas: HTMLCanvasElement;
  /** `now`: render in this call rather than on the next frame (a glide's step, already in a frame). */
  draw: (frame: SkyFrame, now?: boolean) => void;
  dispose: () => void;
};

/** Faint stars that give the disc its body; they are not worlds and cannot be picked. */
export const SKY_DUST_COUNT = 2_400;
const DUST_FIRST_INDEX = 2_000_000;
export const skyDustPoints = (): Array<{ x: number; y: number }> =>
  Array.from({ length: SKY_DUST_COUNT }, (_, n) => galaxyStarPoint(DUST_FIRST_INDEX + n));

/** Pixels per galaxy unit (the disc's radius is 1) at this view. */
export const skyPixelsPerUnit = (view: SectorMapView, boxPx: number): number => view.zoom * (SECTOR_MAP_RIM_PERCENT / 100) * boxPx;

/** Where a galaxy point lands on a canvas `width` × `height` (CSS pixels). */
export const skyScreenPoint = (view: SectorMapView, boxPx: number, width: number, height: number, x: number, y: number): { x: number; y: number } => {
  const scale = skyPixelsPerUnit(view, boxPx);
  return { x: width / 2 + (x - view.x) * scale, y: height / 2 + (y - view.y) * scale };
};

const FREE_COLOUR = "rgba(196, 200, 214, 0.9)";
const FREE_COLOUR_NARROW = "rgba(196, 200, 214, 0.5)";
/** Below this canvas width (a phone) the rings step back so the open sectors lead (UI review 2026-12-05). */
const NARROW_PX = 600;
const HELD_COLOUR = "rgba(246, 226, 180, 0.75)";
const DUST_COLOUR = "rgba(150, 170, 230, 0.35)";
const BACKGROUND_STARS = 500;

/** A small seeded generator, so the 2D sky's background stars do not move between draws. */
const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** The 2D canvas sky: the same stars, drawn flat. Undefined when the canvas has no 2D context (tests). */
export const createSectorMapSky2d = (canvas: HTMLCanvasElement): SectorMapSky | undefined => {
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const dust = skyDustPoints();
  const random = seeded(0x5eed);
  const background = Array.from({ length: BACKGROUND_STARS }, () => ({ x: random(), y: random(), size: 0.5 + random() * 1.2 }));
  const dot = (x: number, y: number, radius: number): void => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  };
  return {
    canvas,
    draw: ({ view, boxPx, free, held }) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const fill = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height));
      fill.addColorStop(0, "#141019");
      fill.addColorStop(1, "#030308");
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "rgba(220, 225, 255, 0.55)";
      for (const star of background) dot(star.x * width, star.y * height, star.size);
      const at = (point: { x: number; y: number }) => skyScreenPoint(view, boxPx, width, height, point.x, point.y);
      ctx.fillStyle = DUST_COLOUR;
      for (const point of dust) {
        const p = at(point);
        dot(p.x, p.y, 1);
      }
      const radius = Math.min(3, 1.5 + view.zoom * 0.1);
      ctx.fillStyle = HELD_COLOUR;
      for (const star of held) {
        const p = at(galaxyStarPoint(star));
        dot(p.x, p.y, radius * 0.8);
      }
      // Unclaimed: a grey ring round a dot, as the 3D sky draws them; smaller and fainter on a phone.
      const narrow = width < NARROW_PX;
      ctx.fillStyle = narrow ? FREE_COLOUR_NARROW : FREE_COLOUR;
      ctx.strokeStyle = narrow ? FREE_COLOUR_NARROW : FREE_COLOUR;
      ctx.lineWidth = 1.2;
      for (const star of free) {
        const p = at(galaxyStarPoint(star));
        dot(p.x, p.y, radius * 0.6);
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius + (narrow ? 2 : 3), 0, Math.PI * 2);
        ctx.stroke();
      }
    },
    dispose: () => undefined
  };
};
