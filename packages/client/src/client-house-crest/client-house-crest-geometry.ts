// Path builders for the House crest devices (client-house-crest-art.ts).
// Every device is drawn on a 48-unit grid as one unfilled line of a single
// weight; these return SVG path data only.

const pt = (x: number, y: number): string => `${x.toFixed(1)} ${y.toFixed(1)}`;

/** A full circle as two arcs (path data, so it joins a device's one path). */
export const circle = (cx: number, cy: number, r: number): string =>
  `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}`;

/** A regular polygon of `sides` round (cx, cy), its first corner at `rotate` degrees (-90 points up). */
export const polygon = (cx: number, cy: number, r: number, sides: number, rotate = -90): string =>
  `M${Array.from({ length: sides }, (_, i) => {
    const a = ((rotate + (360 * i) / sides) * Math.PI) / 180;
    return pt(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }).join("L")}Z`;

/** A star of `points` points between radii `outer` and `inner`, a point straight up. */
export const star = (cx: number, cy: number, outer: number, inner: number, points: number): string =>
  `M${Array.from({ length: points * 2 }, (_, i) => {
    const a = ((-90 + (180 * i) / points) * Math.PI) / 180;
    const r = i % 2 === 0 ? outer : inner;
    return pt(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }).join("L")}Z`;

/** A cog outline: `teeth` flat-topped teeth between radii `inner` and `outer`. */
export const gear = (cx: number, cy: number, outer: number, inner: number, teeth: number): string =>
  `M${Array.from({ length: teeth * 4 }, (_, i) => {
    const a = (2 * Math.PI * i) / (teeth * 4) - Math.PI / 2;
    const r = i % 4 === 1 || i % 4 === 2 ? outer : inner;
    return pt(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }).join("L")}Z`;
