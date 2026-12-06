import { createLandingMap, isBorderEdge, stepLandingMap, type LandingMap } from "./client-auth-landing-map.js";

// Paints the title-screen territory backdrop on #auth-landing-map. Purely
// decorative (aria-hidden): it only animates while the sign-in overlay is on
// screen and the tab is visible, and draws one finished map for reduced motion.

const TILE_PX = 22;
const TILE_PX_SMALL = 14;
const STEP_MS = 120;
const HOLD_MS = 3200;
const HIDDEN_POLL_MS = 1000;
const HOUSE_COLORS = ["#d9ad52", "#c2417a", "#3f9e8f", "#b8501f", "#5b7bd5", "#8fae3c"];
const LAND_COLORS = ["#1a2016", "#1c2318", "#191e15"];
const WATER_COLOR = "#0c1720";
const PREGROW_STEPS = 14;

const claimsPerStep = (map: LandingMap): number => Math.max(2, Math.round((map.cols * map.rows) / 900));

const paint = (ctx: CanvasRenderingContext2D, map: LandingMap, tile: number): void => {
  for (let i = 0; i < map.owner.length; i += 1) {
    const x = (i % map.cols) * tile;
    const y = Math.floor(i / map.cols) * tile;
    const shade = (((i % map.cols) * 73856093) ^ (Math.floor(i / map.cols) * 19349663)) >>> 0;
    ctx.fillStyle = map.water[i] ? WATER_COLOR : LAND_COLORS[shade % LAND_COLORS.length]!;
    ctx.fillRect(x, y, tile, tile);
    const owner = map.owner[i]!;
    if (owner < 0) continue;
    const color = HOUSE_COLORS[owner % HOUSE_COLORS.length]!;
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, tile, tile);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, tile / 9);
    const col = i % map.cols;
    const row = Math.floor(i / map.cols);
    const edges: Array<[boolean, number, number, number, number]> = [
      [row === 0 || isBorderEdge(map, i, i - map.cols), x, y, x + tile, y],
      [row === map.rows - 1 || isBorderEdge(map, i, i + map.cols), x, y + tile, x + tile, y + tile],
      [col === 0 || isBorderEdge(map, i, i - 1), x, y, x, y + tile],
      [col === map.cols - 1 || isBorderEdge(map, i, i + 1), x + tile, y, x + tile, y + tile]
    ];
    ctx.beginPath();
    for (const [draw, x1, y1, x2, y2] of edges) {
      if (!draw) continue;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  }
};

export const startLandingMapCanvas = (deps: {
  canvas: HTMLCanvasElement;
  isShown: () => boolean;
  reducedMotion: boolean;
  seed?: number;
}): (() => void) => {
  const ctx = deps.canvas.getContext("2d");
  if (!ctx) return () => undefined;
  let seed = deps.seed ?? Math.floor(Math.random() * 1e9);
  let map: LandingMap | null = null;
  let tile = TILE_PX;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;

  const reset = (): void => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    deps.canvas.width = Math.round(width * dpr);
    deps.canvas.height = Math.round(height * dpr);
    tile = (width < 600 ? TILE_PX_SMALL : TILE_PX) * dpr;
    const cols = Math.ceil(deps.canvas.width / tile);
    const rows = Math.ceil(deps.canvas.height / tile);
    const houses = Math.max(4, Math.min(HOUSE_COLORS.length, Math.round((cols * rows) / 260)));
    map = createLandingMap(cols, rows, houses, seed);
    seed += 1;
    if (deps.reducedMotion) {
      while (stepLandingMap(map, 4) > 0) { /* grow to the finished map */ }
    } else {
      // Open on a world already in play rather than a few lone tiles.
      for (let i = 0; i < PREGROW_STEPS; i += 1) stepLandingMap(map, claimsPerStep(map));
    }
    paint(ctx, map, tile);
  };

  const tick = (): void => {
    if (stopped) return;
    if (!deps.isShown() || document.hidden || !map) {
      timer = setTimeout(tick, HIDDEN_POLL_MS);
      return;
    }
    if (stepLandingMap(map, claimsPerStep(map)) > 0) {
      paint(ctx, map, tile);
      timer = setTimeout(tick, STEP_MS);
      return;
    }
    timer = setTimeout(() => {
      reset();
      tick();
    }, HOLD_MS);
  };

  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  const onResize = (): void => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(reset, 200);
  };

  reset();
  window.addEventListener("resize", onResize);
  if (!deps.reducedMotion) tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(resizeTimer);
    window.removeEventListener("resize", onResize);
  };
};
