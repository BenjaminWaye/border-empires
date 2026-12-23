import type { CrestCosmeticId } from "@border-empires/shared";

import { CREST_DEVICES } from "./client-house-crest-art.js";
import { INSIGNIA_DEVICE_PLACE, INSIGNIA_FRAME } from "./client-house-crest-insignia.js";
import { esc } from "./client-crest-escape.js";

// House crests as images for the map renderers: the 2D canvas draws them on
// the muster pennant, and the true-3D banner rasterises them into its crest
// atlas (muster-banner-crest-atlas.ts). One image per crest and colour, made
// once from the same device paths the HUD uses, so map and HUD always match.
//
// Two forms: "device", the device alone in a bold line (the 2D pennant, where
// the crest is a few pixels across), and "patch", the device inside the
// insignia's cut-corner outline, as the 3D banner stitches it.

export type CrestImageForm = "device" | "patch";

/** A standalone SVG document for one crest, painted in `color`. Strokes are on the 64-unit insignia square. */
export const crestSvgDocument = (id: CrestCosmeticId, color: string, form: CrestImageForm = "device"): string => {
  const ink = esc(color);
  const line = (d: string, width: number): string =>
    `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linejoin="miter" stroke-linecap="square"/>`;
  // The patch's device sits inside the frame; the bare device fills the square.
  const device = form === "patch"
    ? `${line(INSIGNIA_FRAME, 4)}<g transform="${INSIGNIA_DEVICE_PLACE}">${line(CREST_DEVICES[id], 6.25)}</g>`
    : `<g transform="translate(2 2) scale(1.25)">${line(CREST_DEVICES[id], 5.6)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="96" height="96">${device}</svg>`;
};

export const crestSvgDataUrl = (id: CrestCosmeticId, color: string, form: CrestImageForm = "device"): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(crestSvgDocument(id, color, form))}`;

const images = new Map<string, HTMLImageElement>();
// Keys whose image failed to load and were dropped once so the next request
// tries again. A second failure stays cached as a broken image (no retries
// every frame).
const retried = new Set<string>();

const forgetFailedOnce = (key: string, image: HTMLImageElement): void => {
  if (retried.has(key) || images.get(key) !== image) return;
  retried.add(key);
  images.delete(key);
};

/**
 * The crest as a decoded image, or undefined until it has loaded (the first
 * call starts loading it; a later frame draws it). A failed load is retried
 * once. Bounded: 26 crests, and callers use a fixed colour or two and one form each.
 */
export const crestImage = (id: CrestCosmeticId, color = "#ffffff", form: CrestImageForm = "device"): HTMLImageElement | undefined => {
  if (typeof Image === "undefined") return undefined;
  const key = `${id}|${color}|${form}`;
  let image = images.get(key);
  if (!image) {
    const created = new Image();
    created.decoding = "async";
    created.addEventListener("error", () => forgetFailedOnce(key, created), { once: true });
    created.src = crestSvgDataUrl(id, color, form);
    images.set(key, created);
    image = created;
  }
  return image.complete && image.naturalWidth > 0 ? image : undefined;
};

const loadOnce = (id: CrestCosmeticId, color: string, form: CrestImageForm): Promise<HTMLImageElement | undefined> => {
  const ready = crestImage(id, color, form);
  const image = images.get(`${id}|${color}|${form}`);
  if (ready || !image) return Promise.resolve(ready);
  // Already settled as broken: listeners would never fire.
  if (image.complete) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    image.addEventListener("load", () => resolve(image), { once: true });
    image.addEventListener("error", () => resolve(undefined), { once: true });
  });
};

/** Resolves once the crest image has loaded, trying a failed load once more (undefined if both fail). */
export const loadCrestImage = async (id: CrestCosmeticId, color = "#ffffff", form: CrestImageForm = "device"): Promise<HTMLImageElement | undefined> =>
  (await loadOnce(id, color, form)) ?? loadOnce(id, color, form);
