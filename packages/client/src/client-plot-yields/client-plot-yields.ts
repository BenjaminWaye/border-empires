// While a building is being placed, every plot that can take it shows what it would give there: a coin or food icon and
// a figure, as in Civilization (owner, 2026-12-31). One DOM layer over the canvas placed through the frame's
// projection, so it serves both the 2D canvas and the true-3D renderer.
import { isTrue3DRendererActive } from "../client-renderer-mode.js";
import type { ClientState } from "../client-state/client-state.js";
import { effectIconHtml } from "../client-hud-v2/client-hud-v2-build-effects.js";
import { plotYields, type PlotYield } from "../client-hud-v2/client-hud-v2-town-plot-effect.js";
import { pinAnchor } from "../client-map-tip-pins/client-map-tip-pins.js";
import { townPlotPlacement, type TownPlotPlacement } from "../client-town-plot-placement/client-town-plot-placement.js";
import "./client-plot-yields.css";

type Projection = Parameters<typeof pinAnchor>[0];

export const createPlotYieldLayer = (canvas: HTMLCanvasElement, state: ClientState): { render: (projection: Projection, mapDrawn: boolean) => void } => {
  const doc = canvas.ownerDocument;
  const layer = doc.createElement("div");
  layer.className = "plot-yield-layer";
  canvas.parentElement?.append(layer);
  const labels = new Map<string, HTMLElement>();
  let memo: { candidates: TownPlotPlacement["candidates"]; actionId: string; revision: number; yields: readonly PlotYield[] } | undefined;

  // The figures change only with the pick or the tiles, so the frame loop reuses the last answer.
  const yieldsNow = (pick: TownPlotPlacement): readonly PlotYield[] => {
    if (memo?.candidates === pick.candidates && memo.actionId === pick.actionId && memo.revision === state.tilesRevision) return memo.yields;
    memo = { candidates: pick.candidates, actionId: pick.actionId, revision: state.tilesRevision, yields: plotYields(state, pick) };
    return memo.yields;
  };

  const labelFor = (item: PlotYield): HTMLElement => {
    let label = labels.get(item.key);
    if (!label) {
      label = doc.createElement("div");
      labels.set(item.key, label);
      layer.append(label);
    }
    const html = `${effectIconHtml(item.icon)}<span>+${item.text}</span>`;
    if (label.dataset.html !== html) {
      label.dataset.html = html;
      label.innerHTML = html;
    }
    label.className = `plot-yield${item.best ? " is-best" : ""}${item.value <= 0 ? " is-none" : ""}`;
    return label;
  };

  return {
    render(projection, mapDrawn) {
      const pick = mapDrawn ? townPlotPlacement() : undefined;
      if (!pick && labels.size === 0) return;
      const shown = new Set<string>();
      if (pick) {
        const bounds = canvas.getBoundingClientRect();
        const scaleX = bounds.width / Math.max(1, canvas.width), scaleY = bounds.height / Math.max(1, canvas.height);
        const three = isTrue3DRendererActive();
        for (const item of yieldsNow(pick)) {
          const at = three ? pinAnchor(projection, item.x, item.y, true) : projection.project(item.x, item.y);
          const left = at.sx * scaleX, top = at.sy * scaleY;
          if (!Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0 || left > bounds.width || top > bounds.height) continue;
          shown.add(item.key);
          const style = labelFor(item).style;
          style.left = `${left}px`;
          style.top = `${top}px`;
        }
      } else {
        memo = undefined;
      }
      for (const [key, label] of labels) {
        if (shown.has(key)) continue;
        label.remove();
        labels.delete(key);
      }
    }
  };
};
