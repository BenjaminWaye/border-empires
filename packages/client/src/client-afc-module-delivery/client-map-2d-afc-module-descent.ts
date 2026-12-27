import { AFC_MODULE_TOUCHDOWN_MS, afcModuleHeight, afcModuleStreakAlpha, isAfcModuleFalling } from "./client-afc-module-landing-timeline.js";

/** Tiles above the AFC a module starts from on the flat map. */
const DROP_TILES = 1.6;

/** 2D: a sealed module crate coming down on the AFC, over a landing ring that closes in. `sinceTouchdownMs` is negative while it falls. */
export const drawAfcModuleDescent2D = (ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, sinceTouchdownMs: number): void => {
  const age = sinceTouchdownMs + AFC_MODULE_TOUCHDOWN_MS;
  if (!isAfcModuleFalling(age)) return;
  const height = afcModuleHeight(age);
  const streak = afcModuleStreakAlpha(age);
  const y = cy - height * DROP_TILES * size;
  const half = size * (0.12 + 0.05 * height);
  ctx.save();
  ctx.strokeStyle = `rgba(255, 190, 90, ${0.85 - 0.5 * height})`;
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.beginPath();
  ctx.arc(cx, cy, size * (0.2 + 0.4 * height), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = `rgba(255, 170, 80, ${0.6 * streak})`;
  ctx.beginPath();
  ctx.moveTo(cx - half * 0.8, y - half);
  ctx.lineTo(cx + half * 0.8, y - half);
  ctx.lineTo(cx, y - half - size * 0.7 * streak);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#22282c";
  ctx.fillRect(cx - half, y - half, half * 2, half * 2);
  ctx.strokeStyle = "#d0ac64";
  ctx.lineWidth = Math.max(1, size * 0.025);
  ctx.strokeRect(cx - half, y - half, half * 2, half * 2);
  ctx.fillStyle = "#60e0ff";
  ctx.fillRect(cx - half * 0.3, y - half * 0.3, half * 0.6, half * 0.6);
  ctx.restore();
};
