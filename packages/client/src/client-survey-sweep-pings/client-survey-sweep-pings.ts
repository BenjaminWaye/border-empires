// What a Survey Sweep found, on the map in both renderers. In fast playtest run 2 (2026-12-28) a swept tower looked as if
// nothing had happened: the pings were a tenth of a tile, gone in 12 s, hidden by the clouds over unexplored land and
// never drawn on the 2D map, and a sweep that found nothing said nothing.
import type { SurveySweepPing, SurveySweepPingKind } from "../client-types.js";

/** Long enough to look around the 50x50 area a sweep covers. */
export const SURVEY_SWEEP_PING_MS = 60_000;
const FADE_IN_MS = 400;
const FADE_OUT_MS = 4_000;

/** 0..1: a quick fade in, full strength for most of its life, a fade at the end. */
export const surveySweepPingStrength = (nowMs: number, createdAt: number, expiresAt: number): number =>
  Math.max(0, Math.min(1, (nowMs - createdAt) / FADE_IN_MS, (expiresAt - nowMs) / FADE_OUT_MS));

const count = (n: number, one: string, many: string): string => (n > 0 ? `${n} ${n === 1 ? one : many}` : "");

/** The label over the tower that swept: "2 towns · 5 resources (2 unidentified)", or that there was nothing. */
export const surveySweepLabel = (pings: ReadonlyArray<{ kind: SurveySweepPingKind; unidentified?: true }>): string => {
  const towns = pings.filter((ping) => ping.kind === "town").length;
  const unidentified = pings.filter((ping) => ping.unidentified).length;
  return [count(towns, "town", "towns"), count(pings.length - towns, "resource", "resources") + (unidentified > 0 ? ` (${unidentified} unidentified)` : "")].filter(Boolean).join(" · ") || "Nothing new found";
};

const COLOR: Record<SurveySweepPingKind, string> = { resource: "#8ff1ff", town: "#f2c86a" };

/** The 2D canvas: a diamond (resource) or a square (town) in a ring, as true-3D draws them. */
export const drawSurveySweepPings2D = (
  ctx: CanvasRenderingContext2D,
  pings: readonly SurveySweepPing[],
  tileCenterOnScreen: (wx: number, wy: number) => { sx: number; sy: number },
  size: number,
  nowMs: number
): void => {
  if (pings.length === 0) return;
  const r = Math.max(5, size * 0.28);
  ctx.save();
  ctx.lineWidth = Math.max(1.5, size * 0.06);
  for (const ping of pings) {
    const strength = surveySweepPingStrength(nowMs, ping.createdAt, ping.expiresAt);
    if (strength <= 0) continue;
    const { sx, sy } = tileCenterOnScreen(ping.x, ping.y);
    ctx.globalAlpha = strength;
    ctx.fillStyle = COLOR[ping.kind];
    ctx.strokeStyle = "#0b1418";
    ctx.beginPath();
    if (ping.kind === "town") ctx.rect(sx - r * 0.8, sy - r * 0.8, r * 1.6, r * 1.6);
    else {
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = COLOR[ping.kind];
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.7, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
};
