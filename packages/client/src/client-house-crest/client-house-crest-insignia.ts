import type { CrestCosmeticId } from "@border-empires/shared";

import { CREST_DEVICES, crestTier } from "./client-house-crest-art.js";
import { AETHER_CYAN, prismDefs } from "./client-house-crest-prism.js";

// The House insignia (owner decision 2026-12-22): a flat cut-corner field in
// the House colour, a thin inner keyline, and the crest's device as one white
// line. No gloss, bevel or drop shadow. The keyline says what kind of crest
// it is: faint white for a free crest, dashed aether cyan for one found in a
// waystation, and a turning foil edge for a Prism crest. A House with no
// crest shows the same field with its initial over it (client-house-crest.ts).
//
// The SVG fills its emblem (.house-emblem in client-house-crest.css); CSS
// sets the device's weight (--insignia-weight, heavier on small emblems) and
// any state edge (--emblem-edge / --emblem-edge-dash: "you", truce).

/** The cut-corner field, on a 64-unit square. */
export const INSIGNIA_FRAME = "M15 2H49L62 15V49L49 62H15L2 49V15Z";
/** The keyline inside it. */
export const INSIGNIA_KEYLINE = "M17 7H47L57 17V47L47 57H17L7 47V17Z";
/** Where the 48-unit device sits inside the 64-unit field. */
export const INSIGNIA_DEVICE_PLACE = "translate(12.8 12.8) scale(0.8)";

const DARK_INK = "#10161e";

/** Relative luminance (0..1) of a #rgb / #rrggbb colour; 0 for anything else. */
export const colorLuma = (color: string): number => {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return 0;
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The ink for a field: white, or near-black on a very light House colour so the device never vanishes. */
export const insigniaInk = (color: string): string => (colorLuma(color) > 0.55 ? DARK_INK : "#ffffff");

/** Keeps a colour safe inside an attribute. */
const safeColor = (color: string): string => color.replace(/[^#a-zA-Z0-9(),.% -]/g, "");

const devicePath = (d: string, stroke: string, cls = "house-insignia-device"): string =>
  `<path class="${cls}" d="${d}" fill="none" stroke="${stroke}" stroke-linejoin="miter" stroke-linecap="square"/>`;

const EDGE = `<path class="house-insignia-edge" d="${INSIGNIA_FRAME}" fill="none"/>`;

/**
 * The insignia SVG for a House colour and crest (no crest: the bare field,
 * for an initial to sit on). Sized by its emblem; aria-hidden, as the emblem
 * carries the label.
 */
export const insigniaSvg = (color: string, crest: CrestCosmeticId | undefined): string => {
  const field = safeColor(color);
  const ink = insigniaInk(field);
  const tier = crest ? crestTier(crest) : "free";
  const open = `<svg class="house-insignia is-${tier}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"${crest ? ` data-crest="${crest}"` : ""}>`;
  const device = crest ? `<g transform="${INSIGNIA_DEVICE_PLACE}">${devicePath(CREST_DEVICES[crest], ink)}</g>` : "";
  if (tier === "prism" && crest) {
    const { defs, foil, glow } = prismDefs();
    return `${open}${defs}<path d="${INSIGNIA_FRAME}" fill="#0c1118"/><path d="${INSIGNIA_KEYLINE}" fill="${field}" opacity="0.9"/>` +
      `<path d="${INSIGNIA_FRAME}" fill="none" stroke="url(#${foil})" stroke-width="3.2"/>` +
      `<g filter="url(#${glow})"><g transform="${INSIGNIA_DEVICE_PLACE}">${devicePath(CREST_DEVICES[crest], `url(#${foil})`, "house-insignia-foil")}` +
      `${devicePath(CREST_DEVICES[crest], "#ffffff")}</g></g>${EDGE}</svg>`;
  }
  const keyline = tier === "found"
    ? `<path class="house-insignia-keyline" d="${INSIGNIA_KEYLINE}" fill="none" stroke="${AETHER_CYAN}" stroke-opacity="0.85" stroke-width="1.4" stroke-dasharray="6 3"/>`
    : `<path class="house-insignia-keyline" d="${INSIGNIA_KEYLINE}" fill="none" stroke="${ink}" stroke-opacity="0.28" stroke-width="1"/>`;
  return `${open}<path d="${INSIGNIA_FRAME}" fill="${field}"/>${keyline}${device}${EDGE}</svg>`;
};
