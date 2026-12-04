// 2D canvas half of the captured-muster-flag label (client-muster-capture.ts);
// the true-3D map spawns the same label through its floating-text layer
// (syncMusterCaptureLabels, client-map-3d/client-map-3d-fx-cast-overlays.ts). Rises and fades over the tile.
import { badgePopScale, drawBadgeCanvas } from "../client-map-fx-badge/client-map-fx-badge.js";
import { liveMusterCaptureLabels, MUSTER_CAPTURE_LABEL_MS, type MusterCaptureLabelState } from "./client-muster-capture.js";

const FADE_START = 0.55;
const POP_IN = 0.08;

/** Badge canvases per label id, dropped with their label: drawn once, blitted every frame. */
const badgeById = new Map<number, HTMLCanvasElement>();

export const drawMusterCaptureLabels2D = (
  ctx: CanvasRenderingContext2D,
  state: MusterCaptureLabelState,
  tileCenterOnScreen: (wx: number, wy: number) => { sx: number; sy: number },
  size: number,
  nowMs: number
): void => {
  const labels = liveMusterCaptureLabels(state, nowMs);
  if (badgeById.size > labels.length) {
    const live = new Set(labels.map((label) => label.id));
    for (const id of badgeById.keys()) if (!live.has(id)) badgeById.delete(id);
  }
  if (labels.length === 0) return;
  const restH = Math.max(22, Math.min(64, size * 1.15));
  ctx.save();
  for (const label of labels) {
    let badge = badgeById.get(label.id);
    if (!badge) {
      badge = drawBadgeCanvas(label.text, label.color);
      badgeById.set(label.id, badge);
    }
    const t = Math.min(1, Math.max(0, (nowMs - label.startedAt) / MUSTER_CAPTURE_LABEL_MS));
    const h = restH * badgePopScale(t / POP_IN);
    const w = h * (badge.width / badge.height);
    const { sx, sy } = tileCenterOnScreen(label.x, label.y);
    const y = sy - size * 0.6 - (1 - Math.pow(1 - t, 2)) * size * 1.6;
    ctx.globalAlpha = t < FADE_START ? Math.min(1, t / 0.05) : Math.max(0, 1 - (t - FADE_START) / (1 - FADE_START));
    ctx.drawImage(badge, sx - w / 2, y - h / 2, w, h);
  }
  ctx.restore();
};
