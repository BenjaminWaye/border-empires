// 2D canvas half of the frontier hatch (3D: client-map-3d-frontier-hatch.ts).
// Owner-colour diagonal dashes over a faint wash, so frontier reads as
// "claimed, not settled" on any ground colour instead of a thin flat tint
// that a green or brown empire loses on grass or sand. Same world-anchored
// dash pattern and density ladder as the 3D shader
// (client-frontier-hatch-pattern.ts); 2D snaps to the ladder step instead of
// crossfading. Each step's pattern repeats every few whole tiles, so it is
// baked once into a small block per (owner colour, step) and each map tile
// draws its own cell of that block.
import {
  DEFAULT_FRONTIER_HATCH,
  frontierHatchDashAt,
  frontierHatchMeanOpacity,
  frontierHatchPairs,
  frontierHatchRepeatTiles,
  type FrontierHatch
} from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";

type HatchCanvas = HTMLCanvasElement | OffscreenCanvas;
type HatchContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

// Texels per tile edge per stripe pair: a middle step is drawn at 23-45px
// per pair, so drawImage only ever shrinks it; the densest step keeps
// stretching as you zoom further in (it has no step above).
const TEXELS_PER_PAIR = 48;
const MIN_TEXELS_PER_TILE = 12;
// Least-recently-used eviction past this many (owner colour, step) blocks:
// a block is at most 192x192 RGBA (~147 KB), so the cache stays under ~7 MB.
const MAX_TINTED_BLOCKS = 48;
// Below this many screen pixels between stripes they alias; draw the average.
const MIN_STRIPE_SPACING_PX = 4;

export const frontierHatchTexelsPerTile = (pairs: number): number =>
  Math.max(MIN_TEXELS_PER_TILE, Math.round(TEXELS_PER_PAIR * pairs));

/** Dash coverage (0..1) of one texel of the baked block, 2x2 supersampled. */
export const frontierHatchTexelCoverage = (hatch: FrontierHatch, pairs: number, tx: number, ty: number): number => {
  const texels = frontierHatchTexelsPerTile(pairs);
  let hits = 0;
  for (const oy of [0.25, 0.75]) {
    for (const ox of [0.25, 0.75]) hits += frontierHatchDashAt(hatch, (tx + ox) / texels, (ty + oy) / texels, pairs);
  }
  return hits / 4;
};

const createHatchCanvas = (edge: number): HatchCanvas | undefined => {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(edge, edge);
  if (typeof document === "undefined") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = edge;
  canvas.height = edge;
  return canvas;
};

const positiveMod = (v: number, m: number): number => ((v % m) + m) % m;

export type FrontierHatch2D = {
  /**
   * Paints frontier tile (wx, wy) at screen (px, py, size) in its owner
   * colour: the wash plus dashes. alphaScale multiplies the whole tile
   * (decay blink, breach dimming).
   */
  readonly draw: (ctx: CanvasRenderingContext2D, ownerColor: string, wx: number, wy: number, px: number, py: number, size: number, alphaScale: number) => void;
  /**
   * Paints only the dashes of tile (wx, wy), each texel at `dashAlpha`
   * (the claim plate clips this to the stripes drawn so far). False when
   * the dashes are too fine to draw at this size.
   */
  readonly drawDashes: (ctx: CanvasRenderingContext2D, ownerColor: string, wx: number, wy: number, px: number, py: number, size: number, dashAlpha: number) => boolean;
};

export const createFrontierHatch2D = (hatch: FrontierHatch): FrontierHatch2D => {
  const masks = new Map<number, HatchCanvas>();
  const tinted = new Map<string, HatchCanvas>();
  const mean = frontierHatchMeanOpacity(hatch);
  // Alpha that, drawn over the wash at `wash`, composites to `target`.
  const over = (target: number, wash: number): number => (target - wash) / (1 - wash);

  const maskFor = (pairs: number): HatchCanvas | undefined => {
    const cached = masks.get(pairs);
    if (cached) return cached;
    const edge = frontierHatchRepeatTiles(pairs) * frontierHatchTexelsPerTile(pairs);
    const canvas = createHatchCanvas(edge);
    const ctx = canvas?.getContext("2d") as HatchContext | null | undefined;
    if (!canvas || !ctx) return undefined;
    const image = ctx.createImageData(edge, edge);
    for (let y = 0; y < edge; y += 1) {
      for (let x = 0; x < edge; x += 1) {
        const i = (y * edge + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(frontierHatchTexelCoverage(hatch, pairs, x, y) * 255);
      }
    }
    ctx.putImageData(image, 0, 0);
    masks.set(pairs, canvas);
    return canvas;
  };

  const tintedFor = (ownerColor: string, pairs: number): HatchCanvas | undefined => {
    const key = `${pairs}|${ownerColor}`;
    const cached = tinted.get(key);
    if (cached) {
      // Map keeps insertion order: re-inserting marks this entry most recent.
      tinted.delete(key);
      tinted.set(key, cached);
      return cached;
    }
    const mask = maskFor(pairs);
    const canvas = mask ? createHatchCanvas(mask.width) : undefined;
    const ctx = canvas?.getContext("2d") as HatchContext | null | undefined;
    if (!mask || !canvas || !ctx) return undefined;
    if (tinted.size >= MAX_TINTED_BLOCKS) {
      const oldest = tinted.keys().next().value;
      if (oldest !== undefined) tinted.delete(oldest);
    }
    ctx.fillStyle = ownerColor;
    ctx.fillRect(0, 0, mask.width, mask.height);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
    tinted.set(key, canvas);
    return canvas;
  };

  const drawDashes: FrontierHatch2D["drawDashes"] = (ctx, ownerColor, wx, wy, px, py, size, dashAlpha) => {
    const pairs = frontierHatchPairs(hatch, size);
    if (size / (pairs * Math.SQRT2) < MIN_STRIPE_SPACING_PX) return false;
    const block = tintedFor(ownerColor, pairs);
    if (!block) return false;
    const repeat = frontierHatchRepeatTiles(pairs);
    const texels = frontierHatchTexelsPerTile(pairs);
    ctx.globalAlpha = dashAlpha;
    ctx.drawImage(block, positiveMod(wx, repeat) * texels, positiveMod(wy, repeat) * texels, texels, texels, px, py, size, size);
    ctx.globalAlpha = 1;
    return true;
  };

  const draw: FrontierHatch2D["draw"] = (ctx, ownerColor, wx, wy, px, py, size, alphaScale) => {
    const wash = hatch.gapOpacity * alphaScale;
    ctx.fillStyle = ownerColor;
    ctx.globalAlpha = wash;
    ctx.fillRect(px, py, size, size);
    // Dashes composite to stripeOpacity * alphaScale, so a dimmed tile scales evenly, as in 3D.
    if (!drawDashes(ctx, ownerColor, wx, wy, px, py, size, over(hatch.stripeOpacity * alphaScale, wash))) {
      // Too fine to draw: top the wash up to the hatch's mean, as the 3D shader fades to.
      ctx.globalAlpha = over(mean * alphaScale, wash);
      ctx.fillRect(px, py, size, size);
    }
    ctx.globalAlpha = 1;
  };

  return { draw, drawDashes };
};

/** The map's frontier hatch: one baked-block cache shared by the ownership tint and the 2D claim plate. */
export const defaultFrontierHatch2D = createFrontierHatch2D(DEFAULT_FRONTIER_HATCH);
