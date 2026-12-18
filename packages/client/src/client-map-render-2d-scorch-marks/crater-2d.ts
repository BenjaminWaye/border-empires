import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash } from "../client-scorch-marks/client-scorch-marks.js";

// The hole a Worldbreaker Shot tears in the ground (a "crater" scorch mark on
// its target tile), painted on the 2D map over the whole 3x3 it blasted: a
// spray of thrown-out earth, a raised broken rim, and a deep pit lit from the
// upper left with its far wall catching the light. Molten seams glow in the
// floor while it is fresh. 3D twin: the crater branch of
// client-map-3d-scorch-marks.ts.

/** Crater radius in tiles: the 3x3 blast plus a lip of thrown earth. */
export const CRATER_RADIUS_TILES = 1.75;
const MOLTEN_MS = 20 * 60_000;
const EJECTA_CLODS = 48;

export const drawCrater2D = (ctx: CanvasRenderingContext2D, mark: ScorchMark, sx: number, sy: number, radius: number, nowMs: number): void => {
  const hash = (salt: number): number => scorchMarkHash(mark.x, mark.y, salt);
  // Ejecta: a soft apron of thrown earth, then clods scattered past it, thinning out with distance.
  const apron = ctx.createRadialGradient(sx, sy, radius * 0.85, sx, sy, radius * 1.4);
  apron.addColorStop(0, "rgba(70, 50, 34, 0.7)");
  apron.addColorStop(1, "rgba(70, 50, 34, 0)");
  ctx.fillStyle = apron;
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 1.4, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < EJECTA_CLODS; i += 1) {
    const angle = hash(50 + i) * Math.PI * 2;
    const out = 0.95 + hash(150 + i) ** 2 * 0.65;
    const clod = radius * (0.025 + hash(250 + i) * 0.045) * (1.6 - out * 0.6);
    ctx.fillStyle = hash(350 + i) < 0.5 ? "rgba(58, 42, 28, 0.85)" : "rgba(92, 70, 48, 0.8)";
    ctx.beginPath();
    ctx.arc(sx + Math.cos(angle) * radius * out, sy + Math.sin(angle) * radius * out, Math.max(0.5, clod), 0, Math.PI * 2);
    ctx.fill();
  }
  // Raised rim.
  const rim = ctx.createRadialGradient(sx, sy, radius * 0.7, sx, sy, radius * 1.05);
  rim.addColorStop(0, "rgba(96, 72, 50, 0.95)");
  rim.addColorStop(0.6, "rgba(122, 96, 70, 0.9)");
  rim.addColorStop(1, "rgba(70, 52, 36, 0)");
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 1.05, 0, Math.PI * 2);
  ctx.fill();
  // The pit: its centre offset towards the light so the near wall falls into shadow.
  const pitR = radius * 0.78;
  const pit = ctx.createRadialGradient(sx - pitR * 0.18, sy - pitR * 0.18, pitR * 0.05, sx, sy, pitR);
  pit.addColorStop(0, "rgba(6, 4, 3, 1)");
  pit.addColorStop(0.55, "rgba(22, 15, 10, 1)");
  pit.addColorStop(0.85, "rgba(48, 34, 24, 1)");
  pit.addColorStop(1, "rgba(92, 70, 50, 1)");
  ctx.fillStyle = pit;
  ctx.beginPath();
  ctx.arc(sx, sy, pitR, 0, Math.PI * 2);
  ctx.fill();
  // Far wall catching the light.
  ctx.strokeStyle = "rgba(170, 140, 104, 0.55)";
  ctx.lineWidth = Math.max(1, radius * 0.06);
  ctx.beginPath();
  ctx.arc(sx, sy, pitR * 0.94, Math.PI * 0.05, Math.PI * 0.95);
  ctx.stroke();
  // Molten seams while fresh.
  const heat = Math.max(0, 1 - (nowMs - mark.occurredAt) / MOLTEN_MS);
  if (heat <= 0) return;
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 5; i += 1) {
    // A jagged crack wandering out from near the floor's centre.
    let angle = hash(110 + i) * Math.PI * 2;
    let dist = pitR * hash(120 + i) * 0.2;
    const points: Array<[number, number]> = [[sx + Math.cos(angle) * dist, sy + Math.sin(angle) * dist]];
    for (let step = 0; step < 4; step += 1) {
      angle += (hash(130 + i * 7 + step) - 0.5) * 0.9;
      dist += pitR * (0.1 + hash(140 + i * 7 + step) * 0.08);
      points.push([sx + Math.cos(angle) * dist, sy + Math.sin(angle) * dist]);
    }
    const flicker = 0.65 + 0.35 * Math.sin(nowMs / 230 + i * 1.7);
    for (const [width, alpha, green] of [[0.06, 0.25, 60], [0.022, 0.85, 150]] as const) {
      ctx.strokeStyle = `rgba(255, ${Math.round(green * (0.6 + 0.4 * heat))}, 30, ${(alpha * heat * flicker).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.75, radius * width);
      ctx.beginPath();
      ctx.moveTo(points[0]![0], points[0]![1]);
      for (const [px, py] of points.slice(1)) ctx.lineTo(px, py);
      ctx.stroke();
    }
  }
  ctx.globalCompositeOperation = "source-over";
};
