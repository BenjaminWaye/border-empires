import type { CrestCosmeticId } from "@border-empires/shared";

// House crest charges (docs/cosmetics.md "House crests"). Steampunk icon
// style: "think emoji" -- one bold silhouette per crest on a 24-unit grid,
// strokes no thinner than 1.8 units, so each reads at 16-24 px. Every shape
// is drawn in currentColor; the emblem's field is the House colour and CSS
// outlines the whole glyph (.house-crest-glyph) so it reads on light colours.

const ring = (cx: number, cy: number, r: number, width: number): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="${width}"/>`;

/** `count` rectangular cog teeth round (cx, cy), each `w` wide, from `inner` to `outer`. */
const teeth = (cx: number, cy: number, inner: number, outer: number, count: number, w: number): string =>
  Array.from({ length: count }, (_, i) =>
    `<rect x="${cx - w / 2}" y="${cy - outer}" width="${w}" height="${outer - inner}" rx="0.5" transform="rotate(${(360 / count) * i} ${cx} ${cy})"/>`
  ).join("");

const line = (d: string, width = 2.4): string =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** `count` pointed rays round (cx, cy) from `inner` to `outer`; `w` is each ray's half-width in radians. */
const rays = (cx: number, cy: number, inner: number, outer: number, count: number, w: number, offset = 0): string =>
  Array.from({ length: count }, (_, i) => {
    const a = (((360 / count) * i + offset) * Math.PI) / 180;
    const p = (r: number, da: number): string => `${(cx + Math.sin(a + da) * r).toFixed(2)} ${(cy - Math.cos(a + da) * r).toFixed(2)}`;
    return `M${p(inner, -w)}L${p(outer, 0)}L${p(inner, w)}z`;
  }).join("");

const spanner = (angle: number): string =>
  `<g transform="rotate(${angle} 12 12)"><path fill-rule="evenodd" d="M8.6 5.6a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0z M10.9 2.2h2.2v3.6h-2.2z"/><rect x="10.8" y="8" width="2.4" height="12" rx="1.2"/><circle cx="12" cy="19.8" r="2"/></g>`;

export const CREST_GLYPHS: Record<CrestCosmeticId, string> = {
  "crest-cog": `<g>${teeth(12, 12, 5, 10.2, 8, 3.2)}</g>${ring(12, 12, 5.6, 3.6)}`,
  "crest-anchor": `${ring(12, 4.6, 2, 2)}${line("M12 6.8V20.6M8 9.4h8")}${line("M4.8 13.6c0.4 4.6 3.2 7 7.2 7s6.8-2.4 7.2-7")}<path d="M2.8 14.6l2-3.6 2.2 3.6zM17 14.6l2.2-3.6 2 3.6z"/>`,
  "crest-tower": `<path fill-rule="evenodd" d="M6.5 21V10.5H5V3.5h3v2h2.2v-2h3.6v2H16v-2h3v7h-1.5V21z M10.4 21v-3.6a1.6 1.6 0 0 1 3.2 0V21z M10.9 9.2h2.2v3h-2.2z"/>`,
  "crest-lighthouse": `<path d="M9 21.2l1.3-10.6h3.4l1.3 10.6z M9.4 6.4h5.2v3.6H9.4z M8.8 6.2L12 2.6l3.2 3.6z M6.8 20h10.4v2H6.8z"/><path d="M15.6 7.2l6-2.2v5.4z M8.4 7.2l-6-2.2v5.4z" opacity="0.85"/>`,
  "crest-airship": `<ellipse cx="12.6" cy="9" rx="8.6" ry="4.4"/><path d="M1.6 5.4l3.8 3.6-3.8 3.6z"/><rect x="9.2" y="15.2" width="6.6" height="3.2" rx="1"/>${line("M10.6 13v2.4M14.4 13v2.4", 1.8)}`,
  "crest-spanners": `${spanner(45)}${spanner(-45)}`,
  "crest-gear-wing": `<g>${teeth(8, 15, 3, 6.6, 6, 2.6)}</g>${ring(8, 15, 3.4, 2.6)}<path d="M11.2 13.6C13 7.6 17.4 4 22.4 3.4c-0.6 2.6-2 4.6-4 5.8c1.6 0 2.8 0.4 3.8 1c-1.4 1.4-3 2.2-5 2.4c1 0.6 1.8 1.4 2.2 2.4c-2.8 0.6-5.4 0.4-8.2-1.4z"/>`,
  "crest-key": `${ring(7, 7.4, 3.8, 2.8)}${line("M9.8 10.2L20.6 21", 2.8)}${line("M16.4 16.8l2.6-2.6M19 19.4l2.2-2.2", 2.4)}`,
  "crest-compass": `${ring(12, 12, 6.8, 1.8)}<path d="M12 1.6l2.4 8 8 2.4-8 2.4-2.4 8-2.4-8-8-2.4 8-2.4z"/>`,
  "crest-kraken": `<path fill-rule="evenodd" d="M5.8 12C5.8 5 18.2 5 18.2 12z M8.6 9.4a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0z M13 9.4a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0z"/>${line("M7 12c-1.6 3-3.6 3.6-4.4 6.4M10 12c0 4-1.6 6.4-3.4 8.6M14 12c0 4 1.6 6.4 3.4 8.6M17 12c1.6 3 3.6 3.6 4.4 6.4", 2.2)}`,
  "crest-stag": `<path d="M9.2 10.6h5.6l-1.4 8.4L12 21.4l-1.4-2.4z M8.8 10.8l-2.6-1 1.6 2.6z M15.2 10.8l2.6-1-1.6 2.6z"/>${line("M10.4 10.4C8.6 8 6.6 6 5.6 2.4M7.6 6.6L3.6 6.2M6.4 4.4l2.4-1.8M13.6 10.4C15.4 8 17.4 6 18.4 2.4M16.4 6.6l4-0.4M17.6 4.4l-2.4-1.8", 2)}`,
  "crest-hammer": `<g transform="rotate(-40 12 12)"><rect x="4.4" y="3" width="15.2" height="6" rx="1.2"/><rect x="10.7" y="8" width="2.6" height="14" rx="1.3"/></g>`,
  // Paid crests (USD 0.99 each): richer silhouettes, same one-colour rule, so
  // they stitch on the muster flag like the free ones.
  "crest-phoenix": `<path d="M12 4.2c1.3 0 2.1 1 2 2.2l-0.6 2.6 2.2-1.6C17.6 5.4 19.6 3 22.6 2.2c-0.4 2.4-1.4 4.4-2.8 5.8 1.4-0.2 2.4 0 3.2 0.4-1.4 1.6-3.2 2.6-5 2.8 0.8 0.6 1.2 1.2 1.4 2-2.2 0.4-4-0.2-5.4-1l-0.6 2.6c1.6 0.8 2.6 2.4 2.6 4.2-1-0.8-2-1.2-3-1.2 0.4 1 0.4 2 0 3.2-0.4-1.2-1-2-1-2s-0.6 0.8-1 2c-0.4-1.2-0.4-2.2 0-3.2-1 0-2 0.4-3 1.2 0-1.8 1-3.4 2.6-4.2l-0.6-2.6c-1.4 0.8-3.2 1.4-5.4 1 0.2-0.8 0.6-1.4 1.4-2-1.8-0.2-3.6-1.2-5-2.8 0.8-0.4 1.8-0.6 3.2-0.4C2.8 6.6 1.8 4.6 1.4 2.2c3 0.8 5 3.2 6.8 5.2l2.2 1.6-0.6-2.6c-0.1-1.2 0.7-2.2 2.2-2.2z"/><path d="M12 1l1.2 2.4h-2.4z"/>`,
  "crest-dragon": `<path fill-rule="evenodd" d="M6 22.6C5.2 19.6 3.6 17.6 3.8 14.6L1.4 13.4l2.8-0.8L3 10.6l2.6-0.2L5.4 8 7.4 8.6C7.6 7.6 8 7 8.6 6.4L3.2 1.6 10.6 4.6C11.4 4.4 12.2 4.4 13 4.6L10.8 1l4.4 4.2c1 0.4 1.8 1.2 2.6 2.2L22.6 9l-0.4 1.6-5.4-0.2 1.2 1.2 4.6 1.8-1.2 1.6-5-0.6c-1.2 0-2.2 0.8-2.6 2l-1 7.2z M12.4 8.6l2.6 0.4-1.8 1.2z"/>`,
  "crest-wolf": `<path fill-rule="evenodd" d="M5 2.4l4 4.4h6l4-4.4 0.6 7.4 2 4.2-4.4 1.4-1.6 4.6L12 22l-3.6-2-1.6-4.6-4.4-1.4 2-4.2z M7.6 11.2l2.8 1-0.6 1.4z M16.4 11.2l-2.8 1 0.6 1.4z M10.6 17.4h2.8L12 19z"/>`,
  "crest-sun-lion": `<path fill-rule="evenodd" d="${rays(12, 12, 7.4, 11.6, 16, 0.22, 11)} M12 4.2a7.8 7.8 0 1 0 0.01 0z M12 6c-2.4 0-3.4 1.2-4.4 1.2-0.4 0-0.8 0.4-0.6 1l0.8 4.4c0.4 2.2 1.4 3.6 2.6 4.4l0.4 2.2 1.2 1 1.2-1 0.4-2.2c1.2-0.8 2.2-2.2 2.6-4.4l0.8-4.4c0.2-0.6-0.2-1-0.6-1-1 0-2-1.2-4.4-1.2z"/><path d="M8.6 10l2.4 0.6-0.6 1.2z M15.4 10l-2.4 0.6 0.6 1.2z M10.2 13.4h3.6L12 15.6z"/>${line("M10.4 17.2L12 16l1.6 1.2", 1)}`,
  "crest-eclipse": `<path fill-rule="evenodd" d="${rays(12, 12, 7.4, 11.6, 12, 0.22)} M12 4.4a7.6 7.6 0 1 0 0.01 0z M14.2 6.4a5.6 5.6 0 1 1 -0.01 0z"/>`,
  "crest-orrery": `${ring(12, 12, 9.6, 1.8)}<ellipse cx="12" cy="12" rx="9.6" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="3.8"/><circle cx="19.2" cy="7.6" r="2.2"/><circle cx="4.4" cy="16.6" r="1.7"/>`,
  "crest-storm-cog": `<g>${teeth(12, 12, 8, 11.6, 10, 2.6)}</g><path fill-rule="evenodd" d="M12 3.4a8.6 8.6 0 1 0 0.01 0z M13.8 5.2L8.4 13h3.4l-1.6 5.8 5.8-7.8h-3.4l2.2-5.8z"/>`,
  "crest-ouroboros": `<path d="M15.2 4.4A7.6 7.6 0 1 1 7 5.4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M17.4 7.4l2.2-4.6 0.6 2.6 2.4-0.2z"/><path fill-rule="evenodd" d="M3.4 6.6C4 3.6 6.6 1.6 9.6 2.2l3.4 1.4-2.4 1 2.6 1.2-3.6 0.8C8.4 7.6 7.4 8.6 6.6 9.6z M7.6 4.2a0.9 0.9 0 1 0 0.01 0z"/>`
};

/** The crest as an inline SVG, sized by its container's font size (see .house-crest-glyph). */
export const crestSvg = (id: CrestCosmeticId): string =>
  `<svg class="house-crest-glyph" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${CREST_GLYPHS[id]}</svg>`;
