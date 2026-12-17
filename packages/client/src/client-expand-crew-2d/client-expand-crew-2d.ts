import type { ClientState } from "../client-state/client-state.js";
import { collectFrontierClaims } from "../client-frontier-claim-collect/client-frontier-claim-collect.js";
import { expandCrewFigurePose, expandCrewPlateProgress } from "../client-expand-crew/client-expand-crew.js";
import { CLAIM_GAP_OPACITY, CLAIM_STRIPE_OPACITY, claimStripeBands, claimStripesReversed } from "../client-claim-stripes/client-claim-stripes.js";
import { DEFAULT_FRONTIER_HATCH, frontierHatchPairs } from "../client-frontier-hatch-pattern/client-frontier-hatch-pattern.js";
import { defaultFrontierHatch2D } from "../client-map-render/client-map-render-frontier-hatch-2d.js";
import { drawSoldierGlyph2D } from "../client-map-render/client-map-render-planetary-defense-overlay.js";

// 2D-canvas counterpart of the 3D expand crew (client-map-3d-expand-crew/):
// the 2D renderer is the accessibility fallback, so an EXPAND gets the same
// walk-out-and-patrol on the same clock (client-expand-crew.ts), drawn
// cheaply -- the claim as the frontier dashes drawing in one stripe at a time
// from the crew's side (client-claim-stripes.ts, same as the 3D plate), and the crew as the same soldier glyphs the 2D Planetary Defense patrol
// uses (client-map-render-planetary-defense-overlay.ts), in this player's
// colour, crouching for the closing kneel. Like that patrol, the glyphs are
// skipped below 10px tiles, where only the fill shows. 2D has
// no slow-device gate (that watches the 3D render loop), so only reduced
// motion stands the crew still here. Only
// claims with a crew (this player's own) are drawn here; the 2D map draws
// nothing on-tile for an enemy's claim on this player's frontier.

type WorldToScreen = (x: number, y: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number };

const KNEEL_HEIGHT = 0.7;

// One MediaQueryList for the session, read live each frame (so toggling the
// OS setting takes effect without a reload) without allocating a new one.
let reducedMotionQuery: MediaQueryList | undefined;
const prefersReducedMotion = (): boolean => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  reducedMotionQuery ??= window.matchMedia("(prefers-reduced-motion: reduce)");
  return reducedMotionQuery.matches;
};

// The faint wash fades in under the dashes, then the hatch's own dashes
// (client-map-render-frontier-hatch-2d.ts) are drawn through a clip of the
// stripes drawn so far, so the finished tile matches the frontier exactly.
const drawClaimStripes2D = (ctx: CanvasRenderingContext2D, color: string, wx: number, wy: number, left: number, top: number, size: number, progress: number, reversed: boolean): void => {
  const wash = CLAIM_GAP_OPACITY * progress;
  ctx.fillStyle = color;
  ctx.globalAlpha = wash;
  ctx.fillRect(left, top, size, size);
  const bands = claimStripeBands(wx, wy, frontierHatchPairs(DEFAULT_FRONTIER_HATCH, size), progress, reversed);
  if (bands.length === 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, size, size);
  ctx.clip();
  ctx.beginPath();
  for (const band of bands) {
    band.forEach(([u, v], i) => (i === 0 ? ctx.moveTo(left + u * size, top + v * size) : ctx.lineTo(left + u * size, top + v * size)));
    ctx.closePath();
  }
  ctx.clip();
  // Dashes over the wash at this alpha composite to the hatch's stripe opacity.
  defaultFrontierHatch2D.drawDashes(ctx, color, wx, wy, left, top, size, (CLAIM_STRIPE_OPACITY - wash) / (1 - wash));
  ctx.restore();
};

export function drawExpandCrews2D(
  state: ClientState,
  keyFor: (x: number, y: number) => string,
  worldToScreen: WorldToScreen,
  ctx: CanvasRenderingContext2D,
  // This player's territory colour as the 2D map draws it
  // (effectiveOverlayColor, so the diplomacy lens recolour matches): crew
  // claims are always this player's own.
  ownerColor: string,
  size: number,
  halfW: number,
  halfH: number,
  nowEpochMs: number = Date.now(),
  animate: boolean = !prefersReducedMotion()
): void {
  const claims = collectFrontierClaims(state, keyFor, nowEpochMs);
  if (claims.length === 0) return;
  const glyphH = Math.max(5, size * 0.34);
  ctx.save();
  for (const claim of claims) {
    if (claim.crew <= 0) continue;
    const center = worldToScreen(claim.targetX, claim.targetY, size, halfW, halfH);
    const left = center.sx - size / 2;
    const top = center.sy - size / 2;

    const t = expandCrewPlateProgress(claim, nowEpochMs);
    if (t > 0) drawClaimStripes2D(ctx, ownerColor, claim.targetX, claim.targetY, left, top, size, t, claimStripesReversed(claim.fromStep));

    ctx.globalAlpha = 1;
    if (size < 10) continue;
    for (let i = 0; i < claim.crew; i += 1) {
      const pose = expandCrewFigurePose(claim, i, nowEpochMs, animate);
      if (!pose) continue;
      const h = pose.stance === "kneel" ? glyphH * KNEEL_HEIGHT : glyphH;
      const stride = pose.stance === "walk" ? Math.sin(nowEpochMs * 0.012 + i * 1.7) : 0;
      // Anchored like the Planetary Defense glyphs (feet drawn just below the
      // pose point); tile-local y is screen-down.
      drawSoldierGlyph2D(ctx, left + pose.x * size, top + pose.y * size + glyphH * 0.45, h, Math.sin(pose.yaw) < 0, stride, ownerColor);
    }
  }
  ctx.restore();
}
