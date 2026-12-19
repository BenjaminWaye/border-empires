// Shape helpers shared by the crest art (client-house-crest-art.ts) and the
// gilded paid crests (client-house-crest-gilded.ts). All on the 24-unit grid,
// drawn in currentColor unless a caller recolours them.

export const ring = (cx: number, cy: number, r: number, width: number): string =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="${width}"/>`;

/** `count` rectangular cog teeth round (cx, cy), each `w` wide, from `inner` to `outer`. */
export const teeth = (cx: number, cy: number, inner: number, outer: number, count: number, w: number): string =>
  Array.from({ length: count }, (_, i) =>
    `<rect x="${cx - w / 2}" y="${cy - outer}" width="${w}" height="${outer - inner}" rx="0.5" transform="rotate(${(360 / count) * i} ${cx} ${cy})"/>`
  ).join("");

export const line = (d: string, width = 2.4): string =>
  `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Path data for `count` pointed rays round (cx, cy) from `inner` to `outer`; `w` is each ray's half-width in radians. */
export const rays = (cx: number, cy: number, inner: number, outer: number, count: number, w: number, offset = 0): string =>
  Array.from({ length: count }, (_, i) => {
    const a = (((360 / count) * i + offset) * Math.PI) / 180;
    const p = (r: number, da: number): string => `${(cx + Math.sin(a + da) * r).toFixed(2)} ${(cy - Math.cos(a + da) * r).toFixed(2)}`;
    return `M${p(inner, -w)}L${p(outer, 0)}L${p(inner, w)}z`;
  }).join("");

/** A four-pointed glint centred on (cx, cy), `r` from centre to tip. */
export const glint = (cx: number, cy: number, r: number): string => {
  const w = r * 0.22;
  return `M${cx} ${cy - r}L${cx + w} ${cy - w}L${cx + r} ${cy}L${cx + w} ${cy + w}L${cx} ${cy + r}L${cx - w} ${cy + w}L${cx - r} ${cy}L${cx - w} ${cy - w}z`;
};
