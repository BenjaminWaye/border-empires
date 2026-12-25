import type { ScorchMark } from "@border-empires/shared";
import { scorchMarkHash } from "../client-scorch-marks/client-scorch-marks.js";

// The hole a Worldbreaker Shot tears in the ground (a "crater" scorch mark on
// its target tile), painted on the 2D map over the whole 3x3 it blasted:
// thrown-out earth, a broken rim, ledges stepping down into a dark pit, and
// rubble on them. The sun stands south, as on the 3D map, so the far (north)
// wall is lit and the near one is in shadow. While fresh, embers glow in
// short hairline cracks scattered over the floor -- never long bold strokes,
// which read as a drawn symbol (owner, 2026-12-25). 3D twin: crater-glsl.ts.

/** Crater radius in tiles: the 3x3 blast plus a lip of thrown earth. */
export const CRATER_RADIUS_TILES = 1.75;
const MOLTEN_MS = 20 * 60_000;
const EJECTA_CLODS = 70;
const RUBBLE = 90;
const CRACKS = 26;
/** Below this radius in pixels, clods, rubble and cracks are smaller than a pixel: only the pit and its glow are drawn. */
const DETAIL_MIN_RADIUS_PX = 24;
const OUTLINE_POINTS = 72;

/** Ledges from the rim down to the floor: size (of the radius), lit and shaded colours. */
const LEDGES: ReadonlyArray<{ readonly scale: number; readonly lit: string; readonly shade: string }> = [
  { scale: 0.96, lit: "#8a6b4d", shade: "#5a4330" },
  { scale: 0.84, lit: "#735741", shade: "#2c2018" },
  { scale: 0.72, lit: "#55402f", shade: "#1f1711" },
  { scale: 0.58, lit: "#3a2c21", shade: "#15100c" },
  { scale: 0.42, lit: "#1d1612", shade: "#0c0908" }
];

export const drawCrater2D = (ctx: CanvasRenderingContext2D, mark: ScorchMark, sx: number, sy: number, radius: number, nowMs: number): void => {
  const hash = (salt: number): number => scorchMarkHash(mark.x, mark.y, salt);
  // The rim's broken outline: three waves of the angle, plus a nick per point.
  const outline = (angle: number, ledge: number): number =>
    1 +
    0.07 * Math.sin(angle * 2 + hash(1) * 6.28) +
    0.05 * Math.sin(angle * 5 + hash(2) * 6.28 + ledge * 0.7) +
    0.03 * Math.sin(angle * 11 + hash(3) * 6.28 + ledge * 2.1);
  const tracePit = (scale: number, ledge: number, offsetY: number): void => {
    ctx.beginPath();
    for (let i = 0; i < OUTLINE_POINTS; i += 1) {
      const angle = (i / OUTLINE_POINTS) * Math.PI * 2;
      const r = radius * scale * (outline(angle, ledge) + (hash(400 + ledge * 80 + i) - 0.5) * 0.07);
      const x = sx + Math.cos(angle) * r;
      const y = sy + offsetY + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Ejecta: a soft apron of thrown earth, then clods scattered past it, thinning out with distance.
  const apron = ctx.createRadialGradient(sx, sy, radius * 0.8, sx, sy, radius * 1.4);
  apron.addColorStop(0, "rgba(70, 50, 34, 0.75)");
  apron.addColorStop(0.45, "rgba(70, 50, 34, 0.35)");
  apron.addColorStop(1, "rgba(70, 50, 34, 0)");
  ctx.fillStyle = apron;
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 1.4, 0, Math.PI * 2);
  ctx.fill();
  const detailed = radius >= DETAIL_MIN_RADIUS_PX;
  for (let i = 0; detailed && i < EJECTA_CLODS; i += 1) {
    const angle = hash(50 + i) * Math.PI * 2;
    const out = 0.95 + hash(150 + i) ** 2 * 0.6;
    const clod = radius * (0.012 + hash(250 + i) ** 2 * 0.04) * (1.6 - out * 0.6);
    ctx.fillStyle = hash(350 + i) < 0.5 ? "rgba(58, 42, 28, 0.85)" : "rgba(104, 80, 56, 0.8)";
    ctx.beginPath();
    ctx.arc(sx + Math.cos(angle) * radius * out, sy + Math.sin(angle) * radius * out, Math.max(0.4, clod), 0, Math.PI * 2);
    ctx.fill();
  }

  // Ledges, each sitting a little south of the one above so more of the lit far wall shows.
  LEDGES.forEach(({ scale, lit, shade }, ledge) => {
    const offsetY = radius * 0.025 * ledge;
    const r = radius * scale;
    const face = ctx.createLinearGradient(sx, sy + offsetY - r, sx, sy + offsetY + r);
    face.addColorStop(0, lit);
    face.addColorStop(0.6, shade);
    face.addColorStop(1, shade);
    ctx.fillStyle = face;
    tracePit(scale, ledge, offsetY);
    ctx.fill();
  });
  const floorY = sy + radius * 0.1;

  // Rubble that slid down the walls: a dark stone with its sunlit south edge.
  for (let i = 0; detailed && i < RUBBLE; i += 1) {
    const angle = hash(1_200 + i) * Math.PI * 2;
    const dist = radius * (0.25 + hash(1_300 + i) * 0.62);
    const stone = radius * (0.006 + hash(1_400 + i) ** 3 * 0.024);
    const x = sx + Math.cos(angle) * dist;
    const y = sy + radius * 0.05 + Math.sin(angle) * dist;
    ctx.fillStyle = "rgba(14, 10, 8, 0.7)";
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.4, stone), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(150, 120, 90, ${(0.1 + 0.4 * (dist / radius)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y + stone * 0.4, Math.max(0.3, stone * 0.7), 0, Math.PI);
    ctx.fill();
  }

  const heat = Math.max(0, 1 - (nowMs - mark.occurredAt) / MOLTEN_MS);
  if (heat <= 0) return;
  ctx.globalCompositeOperation = "lighter";
  const glow = ctx.createRadialGradient(sx, floorY, 0, sx, floorY, radius * 0.6);
  glow.addColorStop(0, `rgba(190, 52, 12, ${(0.42 * heat).toFixed(3)})`);
  glow.addColorStop(0.5, `rgba(130, 28, 6, ${(0.2 * heat).toFixed(3)})`);
  glow.addColorStop(1, "rgba(120, 20, 4, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, floorY, radius * 0.6, 0, Math.PI * 2);
  ctx.fill();
  // Hairline cracks: short, kinked, pointing every way, brightest near the middle.
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(0.5, radius * 0.011);
  for (let i = 0; detailed && i < CRACKS; i += 1) {
    const place = hash(1_500 + i) * Math.PI * 2;
    const dist = Math.sqrt(hash(1_530 + i)) * 0.38;
    let x = sx + Math.cos(place) * dist * radius;
    let y = floorY + Math.sin(place) * dist * radius;
    let heading = hash(1_560 + i) * Math.PI * 2;
    const flicker = 0.7 + 0.3 * Math.sin(nowMs / 420 + i * 2.3);
    ctx.strokeStyle = `rgba(255, ${Math.round(70 + 90 * hash(1_590 + i))}, 30, ${(0.8 * heat * flicker * (1 - dist * 1.7)).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let step = 0; step < 3; step += 1) {
      heading += (hash(1_620 + i * 3 + step) - 0.5) * 2;
      const length = radius * (0.025 + hash(1_700 + i * 3 + step) * 0.045);
      x += Math.cos(heading) * length;
      y += Math.sin(heading) * length;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = "source-over";
};
