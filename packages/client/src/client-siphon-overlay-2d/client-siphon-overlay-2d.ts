import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import type { Tile } from "../client-types.js";
import { toroidDelta } from "../client-map-3d-pointer-pick.js";
import { tileIsSiphonDrained } from "../client-siphon-drain/client-siphon-drain.js";

// 2D canvas Siphon overlays (docs/game-mechanics.md "Siphon"), drawn per visible tile
// by client-runtime-loop.ts's two tile passes (2D renderer only; the true-3D
// twins are client-map-3d-siphon-drain/ and the 3D siphon-mode badge):
//   - a drained tile (`tile.sabotage`, still live) gets a slowly turning
//     whirl: a crimson rim with teal arms curling inward. A Siphon redirects
//     output, it doesn't break the site, so this is no longer a red X;
//   - a tower locked into siphon mode (`tile.observatory.siphon`) gets a
//     crimson ring with a teal inward spiral, plus one tether from the
//     drained area's centre (the cast target) to the tower, its dashes
//     flowing towards the tower. The tether is drawn from the tower's tile,
//     so it shows while the tower is on screen.
// Shown for every owner's tower, so a victim can see what is draining them.
const drawDrainWhirl2D = (ctx: CanvasRenderingContext2D, px: number, py: number, size: number, nowMs: number): void => {
  const cx = px + size / 2;
  const cy = py + size / 2;
  const radius = Math.max(3, size / 2 - 2);
  ctx.strokeStyle = "rgba(224, 54, 79, 0.8)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  const spin = -((nowMs % 6_000) / 6_000) * Math.PI * 2;
  ctx.strokeStyle = "rgba(70, 240, 210, 0.9)";
  ctx.beginPath();
  for (let arm = 0; arm < 3; arm += 1) {
    for (let step = 0; step <= 10; step += 1) {
      const t = step / 10;
      const angle = spin + (arm / 3) * Math.PI * 2 + t * Math.PI * 1.4;
      const r = radius * (0.95 - t * 0.55);
      if (step === 0) ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      else ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    }
  }
  ctx.stroke();
};

const drawSiphonTether2D = (
  ctx: CanvasRenderingContext2D,
  tower: Pick<Tile, "x" | "y">,
  target: { targetX: number; targetY: number },
  px: number,
  py: number,
  size: number,
  nowMs: number
): void => {
  const toX = px + size / 2;
  const toY = py + size / 2;
  const fromX = toX + toroidDelta(tower.x, target.targetX, WORLD_WIDTH) * size;
  const fromY = toY + toroidDelta(tower.y, target.targetY, WORLD_HEIGHT) * size;
  if (fromX === toX && fromY === toY) return;
  const lift = Math.min(size * 3, Math.hypot(toX - fromX, toY - fromY) * 0.25);
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(70, 240, 210, 0.75)";
  ctx.setLineDash([size * 0.3, size * 0.2]);
  ctx.lineDashOffset = -((nowMs % 1_000) / 1_000) * size * 0.5; // dashes flow towards the tower
  ctx.beginPath();
  ctx.moveTo(fromX, fromY);
  ctx.quadraticCurveTo((fromX + toX) / 2, Math.min(fromY, toY) - lift, toX, toY);
  ctx.stroke();
  ctx.restore();
};

export const drawSiphonOverlay2D = (
  ctx: CanvasRenderingContext2D,
  tile: Pick<Tile, "x" | "y" | "sabotage" | "observatory">,
  px: number,
  py: number,
  size: number,
  nowMs: number
): void => {
  if (tileIsSiphonDrained(tile, nowMs)) drawDrainWhirl2D(ctx, px, py, size, nowMs);
  if (!tile.observatory?.siphon) return;
  drawSiphonTether2D(ctx, tile, tile.observatory.siphon, px, py, size, nowMs);
  const cx = px + size / 2;
  const cy = py + size / 2;
  const radius = Math.max(3, size / 2 - 2);
  const previousLineWidth = ctx.lineWidth;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 109, 115, 0.95)";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  // Slowly turning inward spiral: "draining toward this tower".
  const spin = ((nowMs % 3_000) / 3_000) * Math.PI * 2;
  ctx.strokeStyle = "rgba(70, 240, 210, 0.95)";
  ctx.beginPath();
  for (let step = 0; step <= 24; step += 1) {
    const t = step / 24;
    const angle = spin + t * Math.PI * 3;
    const r = (radius - 2) * (1 - t * 0.85);
    if (step === 0) ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    else ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
  }
  ctx.stroke();
  ctx.lineWidth = previousLineWidth;
};
