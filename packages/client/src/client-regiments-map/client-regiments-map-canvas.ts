import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { drawSoldierGlyph2D } from "../client-map-render/client-map-render-planetary-defense-overlay.js";
import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { regimentTimeLeft } from "../client-regiments/client-regiments-time.js";
import { regimentColumnLabel, regimentMarchColumns, shownRegimentBattles, type RegimentMarchColumn } from "./client-regiments-map.js";

// Canvas side of the regiments map overlay (client-regiments-map.ts). Both renderers draw on this canvas:
// - 2D map (drawMusterOverlays2D): the road from home to flag, a short file of soldiers in the House's colour
//   walking it, a label with the count, strength and ETA, and the battle markers.
// - true-3D map (createPersistentAlertsFrame, projected through the 3D camera): only the label and the battle
//   markers; the 3D scene walks the company itself (client-map-3d-muster-transit-sync.ts).
// A column walking home gets only its label, at home, in both: the push doesn't say which flag it left.
// Nothing is drawn without a REGIMENTS push (feature off).

type WorldToScreen = (x: number, y: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number };

const WON_COLOR = "#4caf50";
const LOST_COLOR = "#e04f3f";
const LABEL_BG = "rgba(20, 16, 12, 0.78)";
const COLUMN_OFFSETS = [0, -0.28, -0.56];
const COLUMN_SIDESTEP = [0, 0.14, -0.14];

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

// Fractional tile point to screen: the nearest whole tile (so the renderer picks its on-screen wrap copy) plus the fraction.
const project = (worldToScreen: WorldToScreen, wx: number, wy: number, size: number, halfW: number, halfH: number): { sx: number; sy: number } => {
  const tx = Math.round(wx);
  const ty = Math.round(wy);
  const center = worldToScreen(wrap(tx, WORLD_WIDTH), wrap(ty, WORLD_HEIGHT), size, halfW, halfH);
  return { sx: center.sx + (wx - tx) * size, sy: center.sy + (wy - ty) * size };
};

const drawLabel = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void => {
  const fontPx = Math.max(10, Math.min(14, Math.round(size * 0.32)));
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
  const w = ctx.measureText(text).width + fontPx;
  const h = fontPx + 6;
  ctx.fillStyle = LABEL_BG;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = "#f4ead2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y - h / 2 + 0.5);
};

const drawColumn2D = (
  ctx: CanvasRenderingContext2D,
  column: RegimentMarchColumn,
  worldToScreen: WorldToScreen,
  color: string,
  size: number,
  halfW: number,
  halfH: number,
  nowMs: number
): void => {
  const from = project(worldToScreen, column.fromX, column.fromY, size, halfW, halfH);
  const here = project(worldToScreen, column.x, column.y, size, halfW, halfH);
  const end = project(worldToScreen, column.endX, column.endY, size, halfW, halfH);
  // Walked part faint, the road ahead dashed.
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.08);
  ctx.globalAlpha = 0.35;
  ctx.beginPath();
  ctx.moveTo(from.sx, from.sy);
  ctx.lineTo(here.sx, here.sy);
  ctx.stroke();
  if (column.progress < 1) {
    ctx.globalAlpha = 0.75;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(here.sx, here.sy);
    ctx.lineTo(end.sx, end.sy);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.globalAlpha = 1;
  if (size < 10) {
    const at = project(worldToScreen, column.x, column.y, size, halfW, halfH);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(at.sx, at.sy, 3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const glyphH = Math.max(5, size * 0.34);
  const soldiers = Math.min(COLUMN_OFFSETS.length, column.count + 1);
  for (let i = 0; i < soldiers; i += 1) {
    const back = COLUMN_OFFSETS[i]! * Math.min(1, column.progress * 4);
    const wx = column.x + column.dirX * back - column.dirY * COLUMN_SIDESTEP[i]!;
    const wy = column.y + column.dirY * back + column.dirX * COLUMN_SIDESTEP[i]!;
    const at = project(worldToScreen, wx, wy, size, halfW, halfH);
    const stride = Math.sin(nowMs * 0.012 + i * 1.7);
    drawSoldierGlyph2D(ctx, at.sx, at.sy + glyphH * 0.45, glyphH, column.dirX < 0, stride, color);
  }
};

// Crossed swords in a ring, tinted won/lost, fading out over the marker's life.
const drawBattleMarker = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, won: boolean, fade: number): void => {
  const r = Math.max(7, Math.min(18, size * 0.32));
  const tint = won ? WON_COLOR : LOST_COLOR;
  ctx.globalAlpha = 0.25 + 0.75 * fade;
  ctx.fillStyle = "rgba(20, 16, 12, 0.7)";
  ctx.strokeStyle = tint;
  ctx.lineWidth = Math.max(1.5, r * 0.18);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#f4ead2";
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const bx = x - side * r * 0.55;
    const by = y + r * 0.55;
    const tx = x + side * r * 0.55;
    const ty = y - r * 0.55;
    ctx.lineWidth = Math.max(1.5, r * 0.16);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    // Crossguard near the hilt.
    const gx = bx + (tx - bx) * 0.25;
    const gy = by + (ty - by) * 0.25;
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.beginPath();
    ctx.moveTo(gx - r * 0.2, gy - side * r * 0.2);
    ctx.lineTo(gx + r * 0.2, gy + side * r * 0.2);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
  ctx.globalAlpha = 1;
};

export type RegimentMapMarkersOptions = {
  /** 2D map: draw the road and soldiers too. The 3D scene walks its own company, so its pass leaves them out. */
  drawColumns: boolean;
  /** The House's colour (2D soldiers and road). */
  color?: string;
  /** Local epoch ms. */
  nowMs?: number;
};

export function drawRegimentMapMarkers(
  ctx: CanvasRenderingContext2D,
  worldToScreen: WorldToScreen,
  size: number,
  halfW: number,
  halfH: number,
  options: RegimentMapMarkersOptions
): void {
  const store = clientRegiments();
  if (!store) return;
  const nowMs = options.nowMs ?? Date.now();
  const serverNow = nowMs + store.clockOffsetMs;
  const columns = regimentMarchColumns(store.regiments, serverNow);
  const battles = shownRegimentBattles(store.battles, serverNow);
  if (columns.length === 0 && battles.length === 0) return;
  ctx.save();
  for (const { battle, fade } of battles) {
    const at = project(worldToScreen, battle.x, battle.y, size, halfW, halfH);
    drawBattleMarker(ctx, at.sx, at.sy, size, battle.won, fade);
  }
  for (const column of columns) {
    // Walking home: the push doesn't say which flag it left, so only its label shows, at home (as in 3D).
    if (options.drawColumns && !column.standing) drawColumn2D(ctx, column, worldToScreen, options.color ?? "#d9c27a", size, halfW, halfH, nowMs);
    const at = project(worldToScreen, column.x, column.y, size, halfW, halfH);
    drawLabel(ctx, regimentColumnLabel(column, regimentTimeLeft(column.etaMs)), at.sx, at.sy - Math.max(8, size * 0.45), size);
  }
  ctx.restore();
}
