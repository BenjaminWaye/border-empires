// The waystation standards' marks on the 2D siege pennant
// (client-map-render-muster-siege-badge.ts), the 2D counterpart of their
// cloth in 3D (muster-banner-waystation-designs.ts). Each is one simple
// line, smaller than the High-noble standard's gold edge, sun and finial: the
// pennant's field stays the owner's colour, and its shape, the ring and the
// pole never change.
//   Aether circuit: a glowing aether-blue trace along the pennant's lower
//   edge, ending in a node.
//   Warp chevron: a chrome chevron near the pennant's tip, pointing at it,
//   clear of the crest.
//   Void Legion (the Void Legion set): a matte black band along the pole
//   edge, seamed in glowing aether cyan where it meets the House field.
import type { MusterFlagDesign } from "../client-cosmetics/client-cosmetics.js";

export type WaystationPennantDesign = Extract<MusterFlagDesign, "flag-aether-circuit" | "flag-warp-chevron" | "flag-void-legion">;

export const AETHER_TRACE_COLOR = "#62e4ff";
export const CHROME_CHEVRON_COLOR = "#e6edf5";
export const VOID_LEGION_BAND_COLOR = "#07090c";
export const VOID_LEGION_SEAM_COLOR = "#7fe6ff";

/** Traces the pennant's outline: the pole edge, the tip, the lower edge. */
const pennantPath = (ctx: CanvasRenderingContext2D, poleX: number, top: number, radius: number): void => {
  ctx.beginPath();
  ctx.moveTo(poleX, top);
  ctx.lineTo(poleX + radius * 0.85, top + radius * 0.3);
  ctx.lineTo(poleX, top + radius * 0.6);
  ctx.closePath();
};

/** Draws a waystation standard's mark on the pennant; a no-op for every other design. */
export const drawWaystationPennantMark = (
  ctx: CanvasRenderingContext2D,
  design: MusterFlagDesign,
  poleX: number,
  top: number,
  radius: number
): void => {
  if (design !== "flag-aether-circuit" && design !== "flag-warp-chevron" && design !== "flag-void-legion") return;
  ctx.save();
  pennantPath(ctx, poleX, top, radius);
  ctx.clip();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (design === "flag-aether-circuit") {
    // Just inside the lower edge, a step up, then a node.
    // Edged dark, so it reads on a blue field too.
    const inset = radius * 0.1;
    const trace = (): void => {
      ctx.beginPath();
      ctx.moveTo(poleX, top + radius * 0.6 - inset);
      ctx.lineTo(poleX + radius * 0.3, top + radius * 0.5 - inset);
      ctx.lineTo(poleX + radius * 0.38, top + radius * 0.4 - inset * 0.4);
      ctx.lineTo(poleX + radius * 0.6, top + radius * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(poleX + radius * 0.6, top + radius * 0.35, Math.max(0.7, radius * 0.07), 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.strokeStyle = "rgba(6, 14, 24, 0.8)";
    ctx.fillStyle = "rgba(6, 14, 24, 0.8)";
    ctx.lineWidth = Math.max(1.4, radius * 0.16);
    trace();
    ctx.strokeStyle = AETHER_TRACE_COLOR;
    ctx.fillStyle = AETHER_TRACE_COLOR;
    ctx.shadowColor = AETHER_TRACE_COLOR;
    ctx.shadowBlur = Math.max(1, radius * 0.2);
    ctx.lineWidth = Math.max(0.8, radius * 0.08);
    trace();
  } else if (design === "flag-void-legion") {
    // A band no wider than the standard livery's, so the House field stays the pennant's colour.
    const band = radius * 0.16;
    ctx.fillStyle = VOID_LEGION_BAND_COLOR;
    ctx.fillRect(poleX, top, band, radius * 0.6);
    ctx.strokeStyle = VOID_LEGION_SEAM_COLOR;
    ctx.shadowColor = VOID_LEGION_SEAM_COLOR;
    ctx.shadowBlur = Math.max(1, radius * 0.22);
    ctx.lineWidth = Math.max(0.8, radius * 0.06);
    ctx.beginPath();
    ctx.moveTo(poleX + band, top);
    ctx.lineTo(poleX + band, top + radius * 0.6);
    ctx.stroke();
  } else {
    ctx.strokeStyle = "rgba(10, 12, 18, 0.75)";
    ctx.lineWidth = Math.max(1.2, radius * 0.15);
    const chevron = (): void => {
      ctx.beginPath();
      ctx.moveTo(poleX + radius * 0.57, top + radius * 0.17);
      ctx.lineTo(poleX + radius * 0.77, top + radius * 0.3);
      ctx.lineTo(poleX + radius * 0.57, top + radius * 0.43);
    };
    chevron();
    ctx.stroke();
    ctx.strokeStyle = CHROME_CHEVRON_COLOR;
    ctx.lineWidth = Math.max(0.8, radius * 0.09);
    chevron();
    ctx.stroke();
  }
  ctx.restore();
};
