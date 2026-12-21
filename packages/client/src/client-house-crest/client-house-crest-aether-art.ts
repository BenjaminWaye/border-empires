import { line, rays, ring } from "./client-house-crest-shapes.js";

// The waystation crests (owner decision 2026-12-21): devices of the aether
// age, found now and then in a waystation and sold for USD 0.99 each. They
// are drawn plain, like the free crests -- one bold currentColor silhouette
// on the 24-unit grid, strokes no thinner than 1.8 units -- never gilded, so
// they read at roster and pennant size and never hide the House colour more
// than a free crest does.

/** A regular hexagon round (cx, cy), corner `r` from the centre, a corner pointing up. */
const hexagon = (cx: number, cy: number, r: number): string =>
  `M${Array.from({ length: 6 }, (_, i) => {
    const a = (i * Math.PI) / 3;
    return `${(cx + Math.sin(a) * r).toFixed(2)} ${(cy - Math.cos(a) * r).toFixed(2)}`;
  }).join("L")}z`;

/** Short spokes from `inner` to `outer` round (cx, cy), every 60 degrees from `offset`. */
const spokes = (cx: number, cy: number, inner: number, outer: number, offset: number): string =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 + offset) * Math.PI) / 180;
    const p = (r: number): string => `${(cx + Math.sin(a) * r).toFixed(2)} ${(cy - Math.cos(a) * r).toFixed(2)}`;
    return `M${p(inner)}L${p(outer)}`;
  }).join("");

/** Four arcs of radius `r` round (cx, cy), one in each quarter between the long rays. */
const shell = (cx: number, cy: number, r: number): string =>
  [0, 90, 180, 270].map((start) => {
    const p = (deg: number): string => `${(cx + Math.sin((deg * Math.PI) / 180) * r).toFixed(2)} ${(cy - Math.cos((deg * Math.PI) / 180) * r).toFixed(2)}`;
    return `M${p(start + 22)}A${r} ${r} 0 0 1 ${p(start + 68)}`;
  }).join("");

export const AETHER_CREST_GLYPHS = {
  // The lost World Engine: a great clamped ring, a point of raw aether burning at its heart.
  "crest-world-engine": `${ring(12, 12, 7.4, 2.4)}<g transform="rotate(45 12 12)"><rect x="10.3" y="0.6" width="3.4" height="4.4" rx="0.8"/><rect x="10.3" y="19" width="3.4" height="4.4" rx="0.8"/><rect x="0.6" y="10.3" width="4.4" height="3.4" rx="0.8"/><rect x="19" y="10.3" width="4.4" height="3.4" rx="0.8"/></g><circle cx="12" cy="12" r="2"/><path d="${rays(12, 12, 1.4, 5.4, 4, 0.5)}${rays(12, 12, 1.4, 4.2, 4, 0.6, 45)}"/>`,
  // An energy lance raised on the slant: grip and emitter, and the blade of light standing off it, alight down its core.
  "crest-aether-lance": `<g transform="rotate(45 12 12)"><path fill-rule="evenodd" d="M9.8 3.2a2.2 2.2 0 0 1 4.4 0V13h-4.4z M11.3 3.6V11.4h1.4V3.6z"/><path d="M7.8 14.4h8.4l-1.6 2.4H9.4z"/><rect x="10.6" y="16.4" width="2.8" height="4.8" rx="0.6"/><circle cx="12" cy="22" r="1.6"/></g>`,
  // A starship climbing, swept wings and its engines burning behind it.
  "crest-starship": `<g transform="rotate(40 12 12)"><path fill-rule="evenodd" d="M12 0.8C14 3.4 14.8 7.4 14.8 11.6L19.8 16.4V19L14.6 17.4L13.8 18.8H10.2L9.4 17.4L4.2 19V16.4L9.2 11.6C9.2 7.4 10 3.4 12 0.8z M12 5.6a1.3 1.3 0 1 0 0.01 0z"/><path d="M10.2 19.8h3.6L12 23.8z"/></g>`,
  // A comet: a bright head trailing a long tail of fire.
  "crest-comet": `<circle cx="16.6" cy="7.4" r="4.4"/><path d="M13.2 4.6L2.2 21.8 19.4 10.8z"/>${line("M10.6 3.2L5.4 8.4M20.8 13.4l-5.2 5.2", 2)}`,
  // A six-sided reactor core, its glowing heart throwing light to every wall.
  "crest-reactor": `<path d="${hexagon(12, 12, 10)}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.4"/>${line(spokes(12, 12, 5.4, 7.4, 30), 2)}`,
  // A nova: a star bursting into light, its shell of fire flung outward.
  "crest-nova": `<circle cx="12" cy="12" r="3.4"/><path d="${rays(12, 12, 3, 11.8, 4, 0.32)}${rays(12, 12, 3, 7.6, 4, 0.4, 45)}"/>${line(shell(12, 12, 9.4), 1.9)}`
} as const;
