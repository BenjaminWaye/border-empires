import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { isHoldingCapturedGround, liveCaptureHoldKeys } from "./client-capture-hold/client-capture-hold.js";
import { drawSoldierGlyph2D } from "./client-map-render/client-map-render-planetary-defense-overlay.js";
import { toroidDelta } from "./client-map-3d-pointer-pick.js";
import type { ClientState } from "./client-state/client-state.js";

// True-3D: a small badge over ground a rival has just taken, with a soldier and the seconds its troops stay. The squad
// itself stands there in its House's colour, on a map painted in that colour and often under trees (owner 2027-01-01:
// "Why can't I see their soldiers holding it?"). The 2D map draws figures with a bar (client-map-2d-capture-hold-overlay.ts).
// Your own ground gets none: a sweep would cover it in badges.

/** The badges nearest the view; a rival's sweep can hold dozens of tiles. */
const MAX_BADGES = 12;

export type HeldGroundBadge = { x: number; y: number; ownerId: string; seconds: number };

export const heldGroundBadges = (
  state: Pick<ClientState, "tiles" | "me" | "camX" | "camY" | "activeBattles">,
  nowEpochMs: number
): HeldGroundBadge[] =>
  liveCaptureHoldKeys(nowEpochMs)
    .flatMap((key) => {
      const tile = state.tiles.get(key);
      if (!tile?.ownerId || tile.ownerId === state.me || state.activeBattles.has(key) || !isHoldingCapturedGround(tile, nowEpochMs)) return [];
      const distSq = toroidDelta(state.camX, tile.x, WORLD_WIDTH) ** 2 + toroidDelta(state.camY, tile.y, WORLD_HEIGHT) ** 2;
      return [{ distSq, badge: { x: tile.x, y: tile.y, ownerId: tile.ownerId, seconds: Math.ceil((tile.captureHoldUntil! - nowEpochMs) / 1_000) } }];
    })
    .sort((a, b) => a.distSq - b.distSq)
    .slice(0, MAX_BADGES)
    .map(({ badge }) => badge);

export const drawHeldGroundBadges = (
  ctx: CanvasRenderingContext2D,
  badges: readonly HeldGroundBadge[],
  worldToScreen: (x: number, y: number, size: number, halfW: number, halfH: number) => { sx: number; sy: number },
  size: number,
  halfW: number,
  halfH: number,
  colorFor: (ownerId: string) => string
): void => {
  // Zoomed far out a badge would hide the land it is about.
  if (size < 14 || badges.length === 0) return;
  ctx.save();
  const h = Math.max(18, Math.min(24, size * 0.4));
  ctx.font = `600 ${Math.round(h * 0.55)}px system-ui, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const badge of badges) {
    const { sx, sy } = worldToScreen(badge.x, badge.y, size, halfW, halfH);
    const text = `${badge.seconds}s`;
    const w = ctx.measureText(text).width + h * 1.35;
    const left = sx - w / 2;
    const top = sy - Math.max(h, size * 0.5) - h / 2;
    ctx.fillStyle = "rgba(20, 16, 12, 0.85)";
    ctx.strokeStyle = colorFor(badge.ownerId);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(left, top, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    drawSoldierGlyph2D(ctx, left + h * 0.55, top + h * 0.85, h * 0.7, false, 0, "#f4ead2");
    ctx.fillStyle = "#f4ead2";
    ctx.fillText(text, left + h * 0.95, top + h / 2 + 0.5);
  }
  ctx.restore();
};
