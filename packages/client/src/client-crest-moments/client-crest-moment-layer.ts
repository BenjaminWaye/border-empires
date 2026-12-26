// Draws crest moments (client-crest-moments.ts) over the map: the winning
// House's Prism crest rises above the captured tile in its insignia, with a
// burst in its accent colour, then fades. Like the tip pins
// (client-map-tip-pins.ts) it is DOM placed through the frame's projection,
// so one layer serves the 2D canvas and the true-3D renderer;
// isTrue3DRendererActive picks each renderer's anchor (pinAnchor), clear of
// the models on the tile in 3D. Free crests and Houses without a crest show
// nothing: the moment is part of what a paid crest is.
import type { CrestCosmeticId } from "@border-empires/shared";

import { isTrue3DRendererActive } from "../client-renderer-mode.js";
import { PHOTO_MODE_BODY_CLASS } from "../client-photo-mode/client-photo-mode.js";
import { pinAnchor } from "../client-map-tip-pins/client-map-tip-pins.js";
import { isPrismCrest } from "../client-house-crest/client-house-crest-art.js";
import { insigniaSvg } from "../client-house-crest/client-house-crest-insignia.js";
import { prismAccent } from "../client-house-crest/client-house-crest-prism.js";
import { crestFor } from "../client-house-crest/client-house-crest.js";
import type { ClientState } from "../client-state/client-state.js";
import { hasCrestMoments, liveCrestMoments, setCrestMomentOwnerFilter, type CrestMoment } from "./client-crest-moments.js";
import "./client-crest-moments.css";

interface Projection { readonly size: number; readonly project: (x: number, y: number) => { sx: number; sy: number } }

/** The markup of one moment: a burst and the House's emblem bearing its crest. */
export const crestMomentHtml = (crest: CrestCosmeticId, color: string): string => {
  const [r, g, b] = prismAccent(crest);
  return `<span class="crest-moment-burst" style="--moment-stone:rgb(${r},${g},${b})"></span>` +
    `<span class="crest-moment-emblem house-emblem">${insigniaSvg(color, crest)}</span>`;
};

/** The House's Prism crest, if it shows one: only those have a moment. */
export const momentCrest = (state: Pick<ClientState, "playerCosmetics">, moment: CrestMoment): CrestCosmeticId | undefined => {
  const crest = crestFor(state, moment.ownerId);
  return crest && isPrismCrest(crest) ? crest : undefined;
};

/** The moment layer over the map canvas; `render` runs every frame with the frame's projection. */
export function createCrestMomentLayer(canvas: HTMLCanvasElement, state: Pick<ClientState, "playerCosmetics" | "playerColors">): {
  render: (projection: Projection, mapDrawn?: boolean) => void;
  dispose: () => void;
} {
  setCrestMomentOwnerFilter((ownerId) => momentCrest(state, { id: 0, x: 0, y: 0, ownerId, startedAt: 0 }) !== undefined);
  const doc = canvas.ownerDocument;
  const layer = doc.createElement("div");
  layer.className = "crest-moment-layer";
  canvas.parentElement?.append(layer);
  const elements = new Map<number, HTMLDivElement>();
  return {
    render(projection, mapDrawn = true) {
      if (elements.size === 0 && !hasCrestMoments()) return;
      const live = mapDrawn && !doc.body.classList.contains(PHOTO_MODE_BODY_CLASS) ? liveCrestMoments() : [];
      const bounds = canvas.getBoundingClientRect();
      const scaleX = bounds.width / Math.max(1, canvas.width), scaleY = bounds.height / Math.max(1, canvas.height);
      const three = isTrue3DRendererActive();
      const kept = new Set<number>();
      for (const moment of live) {
        const crest = momentCrest(state, moment);
        if (!crest) continue;
        const at = pinAnchor(projection, moment.x, moment.y, three);
        const left = at.sx * scaleX, top = at.sy * scaleY;
        if (!Number.isFinite(left) || !Number.isFinite(top) || left < 0 || top < 0 || left > bounds.width || top > bounds.height) continue;
        kept.add(moment.id);
        let el = elements.get(moment.id);
        if (!el) {
          el = doc.createElement("div");
          el.className = "crest-moment";
          el.setAttribute("aria-hidden", "true");
          el.innerHTML = crestMomentHtml(crest, state.playerColors.get(moment.ownerId) ?? "#5a4828");
          layer.append(el);
          elements.set(moment.id, el);
        }
        el.style.left = `${left.toFixed(1)}px`;
        el.style.top = `${top.toFixed(1)}px`;
      }
      for (const [id, el] of elements) {
        if (kept.has(id)) continue;
        el.remove();
        elements.delete(id);
      }
    },
    dispose() {
      setCrestMomentOwnerFilter(undefined);
      elements.clear();
      layer.remove();
    }
  };
}
