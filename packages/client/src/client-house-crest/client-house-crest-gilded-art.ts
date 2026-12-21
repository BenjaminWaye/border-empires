import type { CrestCosmeticId } from "@border-empires/shared";

import { glint, line, rays, ring, teeth } from "./client-house-crest-shapes.js";

// The gilded (paid) crests' artwork, on the 24-unit grid. Each crest is cast
// as a gold relic (client-house-crest-relic.ts): its `gold` parts are domed
// metal, `engrave` paths are grooves chased into them, and `gems` are stones
// set in them. A part with `spin` moves (client-house-crest-gilded.css). The
// `glow` is lit detail drawn over the relic: embers, sparks, a flash.
//
// The gold of every part, in currentColor, is the crest's silhouette: what
// the map stitches on muster flags (CREST_GLYPHS).

export type RGB = readonly [number, number, number];
export type CrestGem = { readonly d: string; readonly color: RGB; readonly evenOdd?: boolean };
export type CrestPart = {
  readonly gold: string;
  /** Path data for grooves cut into the gold. */
  readonly engrave?: string;
  readonly gems?: readonly CrestGem[];
  /** The part's motion class, and the point it turns about when not the centre. */
  readonly spin?: { readonly cls: string; readonly origin?: readonly [number, number] };
};
export type GildedArt = {
  /** Painted in order: the first part lies lowest. */
  readonly parts: readonly CrestPart[];
  readonly glow: string;
  /** What it does, for the shop. */
  readonly motion: string;
};

const RUBY: RGB = [228, 34, 58];
const AMBER: RGB = [255, 150, 24];
const SAPPHIRE: RGB = [60, 150, 255];
const EMERALD: RGB = [36, 214, 96];
const LAPIS: RGB = [44, 86, 230];
const OBSIDIAN: RGB = [62, 54, 98];
const STORM: RGB = [110, 214, 255];

const anim = (name: string, body: string, extra = ""): string => `<g class="crest-anim ${name}"${extra}>${body}</g>`;
const ember = (cx: number, cy: number, delay: number, fill: string): string =>
  `<circle class="crest-anim crest-ember" cx="${cx}" cy="${cy}" r="0.75" fill="${fill}" style="--crest-d:${delay}s"/>`;
const circle = (cx: number, cy: number, r: number): string => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** Short grooves across a ring of radius `r` round (cx, cy), every `step` degrees from `from` to `to`. */
const ringTicks = (cx: number, cy: number, r: number, half: number, from: number, to: number, step: number): string => {
  let d = "";
  for (let a = from; a <= to; a += step) {
    const rad = (a * Math.PI) / 180;
    const p = (rr: number): string => `${(cx + Math.sin(rad) * rr).toFixed(2)} ${(cy - Math.cos(rad) * rr).toFixed(2)}`;
    d += `M${p(r - half)}L${p(r + half)}`;
  }
  return d;
};

const PHOENIX_BODY = "M12 4.2c1.3 0 2.1 1 2 2.2l-0.6 2.6 2.2-1.6C17.6 5.4 19.6 3 22.6 2.2c-0.4 2.4-1.4 4.4-2.8 5.8 1.4-0.2 2.4 0 3.2 0.4-1.4 1.6-3.2 2.6-5 2.8 0.8 0.6 1.2 1.2 1.4 2-2.2 0.4-4-0.2-5.4-1l-0.6 2.6c1.6 0.8 2.6 2.4 2.6 4.2-1-0.8-2-1.2-3-1.2 0.4 1 0.4 2 0 3.2-0.4-1.2-1-2-1-2s-0.6 0.8-1 2c-0.4-1.2-0.4-2.2 0-3.2-1 0-2 0.4-3 1.2 0-1.8 1-3.4 2.6-4.2l-0.6-2.6c-1.4 0.8-3.2 1.4-5.4 1 0.2-0.8 0.6-1.4 1.4-2-1.8-0.2-3.6-1.2-5-2.8 0.8-0.4 1.8-0.6 3.2-0.4C2.8 6.6 1.8 4.6 1.4 2.2c3 0.8 5 3.2 6.8 5.2l2.2 1.6-0.6-2.6c-0.1-1.2 0.7-2.2 2.2-2.2z";
const PHOENIX_FEATHERS = "M9.4 8.9L4.8 5 M9 10.2L4.2 8.4 M8.6 11.4L5.4 11.3 M14.6 8.9L19.2 5 M15 10.2L19.8 8.4 M15.4 11.4L18.6 11.3 M12 9.6v3.6 M11.3 16.3l-0.5 2.6 M12.7 16.3l0.5 2.6";
const DRAGON_HEAD = "M6 22.6C5.2 19.6 3.6 17.6 3.8 14.6L1.4 13.4l2.8-0.8L3 10.6l2.6-0.2L5.4 8 7.4 8.6C7.6 7.6 8 7 8.6 6.4L3.2 1.6 10.6 4.6C11.4 4.4 12.2 4.4 13 4.6L10.8 1l4.4 4.2c1 0.4 1.8 1.2 2.6 2.2L22.6 9l-0.4 1.6-5.4-0.2 1.2 1.2 4.6 1.8-1.2 1.6-5-0.6c-1.2 0-2.2 0.8-2.6 2l-1 7.2z";
const DRAGON_EYE = "M12.6 8.3l3 0.5-2 1.3z";
const DRAGON_SCALES = "M6.4 15.2q1.6 1.2 3.2 0 M9.8 15.2q1.6 1.2 3.2 0 M7.6 17.8q1.6 1.2 3.2 0 M11 17.8q1.4 1 2.6 0 M6.8 20.4q1.6 1.2 3.2 0 M10.2 20.4q1.6 1.2 3.2 0 M9 6.8L12.4 6.2 M15.6 9.4L20.4 9.8";
const WOLF_HEAD = "M5 2.4l4 4.4h6l4-4.4 0.6 7.4 2 4.2-4.4 1.4-1.6 4.6L12 22l-3.6-2-1.6-4.6-4.4-1.4 2-4.2z M7.6 11.2l2.8 1-0.6 1.4z M16.4 11.2l-2.8 1 0.6 1.4z M10.6 17.4h2.8L12 19z";
const WOLF_EYES = "M7.6 11.2l2.8 1-0.6 1.4z M16.4 11.2l-2.8 1 0.6 1.4z";
const WOLF_FUR = "M12 7.8v3.2 M10.2 7.6l0.6 2.4 M13.8 7.6l-0.6 2.4 M6.2 14.4l2.6 0.5 M17.8 14.4l-2.6 0.5 M6 4.8l1.4 3 M18 4.8l-1.4 3 M9.6 16.4l1 1.8 M14.4 16.4l-1 1.8";
const LION_FACE = "M12 4.2a7.8 7.8 0 1 0 0.01 0z M12 6c-2.4 0-3.4 1.2-4.4 1.2-0.4 0-0.8 0.4-0.6 1l0.8 4.4c0.4 2.2 1.4 3.6 2.6 4.4l0.4 2.2 1.2 1 1.2-1 0.4-2.2c1.2-0.8 2.2-2.2 2.6-4.4l0.8-4.4c0.2-0.6-0.2-1-0.6-1-1 0-2-1.2-4.4-1.2z";
const LION_EYES = "M8.6 10l2.4 0.6-0.6 1.2z M15.4 10l-2.4 0.6 0.6 1.2z";
const LION_NOSE = "M10.2 13.4h3.6L12 15.6z";
const STORM_DISC = "M12 3.4a8.6 8.6 0 1 0 0.01 0z M13.8 5.2L8.4 13h3.4l-1.6 5.8 5.8-7.8h-3.4l2.2-5.8z";
const STORM_BOLT = "M13.8 5.2L8.4 13h3.4l-1.6 5.8 5.8-7.8h-3.4l2.2-5.8z";
const SERPENT = `<path d="M15.2 4.4A7.6 7.6 0 1 1 7 5.4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M17.4 7.4l2.2-4.6 0.6 2.6 2.4-0.2z"/><path fill-rule="evenodd" d="M3.4 6.6C4 3.6 6.6 1.6 9.6 2.2l3.4 1.4-2.4 1 2.6 1.2-3.6 0.8C8.4 7.6 7.4 8.6 6.6 9.6z M7.6 4.2a0.9 0.9 0 1 0 0.01 0z"/>`;

export const GILDED: Partial<Record<CrestCosmeticId, GildedArt>> = {
  // Rises on its own fire: the crown flame flickers, embers drift up from the tail, a ruby burns in its brow.
  "crest-phoenix": {
    parts: [
      { gold: `<path d="${PHOENIX_BODY}"/>`, engrave: PHOENIX_FEATHERS, gems: [{ d: circle(12, 6.1, 0.85), color: RUBY }] },
      { gold: `<path d="M12 0.6l1.4 2.8h-2.8z"/>`, spin: { cls: "crest-flicker", origin: [12, 3.4] } }
    ],
    glow: ember(11.2, 21.4, 0, "#ffd37a") + ember(12.8, 21.8, 0.9, "#ff9a3c") + ember(12, 20.6, 1.7, "#ffe9a8"),
    motion: "A ruby burns in its brow; its crown flame flickers and embers rise from its tail."
  },
  // Scaled in gold, an amber eye that smoulders, sparks spitting from its jaws.
  "crest-dragon": {
    parts: [{ gold: `<path d="${DRAGON_HEAD}"/>`, engrave: DRAGON_SCALES, gems: [{ d: DRAGON_EYE, color: AMBER }] }],
    glow: anim("crest-pulse", `<path d="${DRAGON_EYE}" fill="#ffcf4a"/>`) +
      `<circle class="crest-anim crest-spark" cx="20.4" cy="11.6" r="0.7" fill="#ffb347"/>` +
      `<circle class="crest-anim crest-spark" cx="20.4" cy="11.6" r="0.55" fill="#ffe7a0" style="--crest-d:0.7s"/>`,
    motion: "Scaled in gold, its amber eye smoulders and sparks spit from its jaws."
  },
  // Sapphire eyes that burn and dim.
  "crest-wolf": {
    parts: [{ gold: `<path fill-rule="evenodd" d="${WOLF_HEAD}"/>`, engrave: WOLF_FUR, gems: [{ d: WOLF_EYES, color: SAPPHIRE }] }],
    glow: anim("crest-pulse", `<path d="${WOLF_EYES}" fill="#d6f4ff"/>`),
    motion: "Its sapphire eyes burn ice-white, and dim."
  },
  // The mane blazes round, slowly, like the sun it is; ruby eyes.
  "crest-sun-lion": {
    parts: [
      { gold: `<path d="${rays(12, 12, 7.4, 11.6, 16, 0.22, 11)}"/>`, spin: { cls: "crest-spin" } },
      { gold: `<path fill-rule="evenodd" d="${LION_FACE}"/><path d="${LION_EYES}"/><path d="${LION_NOSE}"/>${line("M10.4 17.2L12 16l1.6 1.2", 1)}`, engrave: ringTicks(12, 12, 6.95, 0.5, -112.5, 112.5, 22.5), gems: [{ d: LION_EYES, color: RUBY }] }
    ],
    glow: "",
    motion: "Ruby-eyed, its blazing mane turns, slow as the sun."
  },
  // An obsidian moon; the corona turns, and a diamond-ring flare blazes at its edge.
  "crest-eclipse": {
    parts: [
      { gold: `<path d="${rays(12, 12, 7.4, 11.6, 12, 0.22)}"/>`, spin: { cls: "crest-spin-back" } },
      { gold: `<path fill-rule="evenodd" d="M12 4.4a7.6 7.6 0 1 0 0.01 0z M14.2 6.4a5.6 5.6 0 1 1 -0.01 0z"/>`, gems: [{ d: circle(14.2, 12, 5.1), color: OBSIDIAN }] }
    ],
    glow: anim("crest-twinkle", `<path d="${glint(19.1, 9.3, 3.4)}" fill="#fffbe6"/>`),
    motion: "An obsidian moon; the corona turns, and a diamond-ring flare blazes at its edge."
  },
  // A working orrery round a lapis world: two moons on their rings, at their own speeds.
  "crest-orrery": {
    parts: [
      { gold: `${ring(12, 12, 9.6, 1.8)}<ellipse cx="12" cy="12" rx="9.6" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="3.8"/>`, gems: [{ d: circle(12, 12, 3.3), color: LAPIS }] },
      { gold: `<circle cx="12" cy="2.4" r="2.2"/>`, spin: { cls: "crest-orbit" } },
      { gold: `<circle cx="12" cy="5.6" r="1.4"/>`, spin: { cls: "crest-orbit-fast" } }
    ],
    glow: "",
    motion: "Two gold moons orbit a lapis world, each at its own speed."
  },
  // The great cog turns; a storm-crystal bolt at its heart strikes white.
  "crest-storm-cog": {
    parts: [
      { gold: teeth(12, 12, 8, 11.6, 10, 2.6), spin: { cls: "crest-spin" } },
      { gold: `<path fill-rule="evenodd" d="${STORM_DISC}"/>`, engrave: circle(12, 12, 7.3), gems: [{ d: STORM_BOLT, color: STORM }] }
    ],
    glow: anim("crest-flash", `<path d="${STORM_BOLT}" fill="#fff8d0"/>`),
    motion: "The great cog turns, and the storm-crystal bolt at its heart strikes white."
  },
  // Forever chasing its own tail: gold scales, an emerald eye.
  "crest-ouroboros": {
    parts: [{ gold: SERPENT, engrave: ringTicks(11.87, 11.23, 7.6, 1.1, 36, 312, 18), gems: [{ d: circle(7.6, 4.2, 0.9), color: EMERALD }], spin: { cls: "crest-spin" } }],
    glow: anim("crest-spin", `<circle cx="7.6" cy="4.2" r="0.9" fill="#9dff8a"/>`),
    motion: "Gold-scaled, it turns forever chasing its own tail, its emerald eye alight."
  }
};

/** Whether a crest is drawn gilded: the eight relic crests, not the plain waystation crests (which are also paid). */
export const hasGildedArt = (id: CrestCosmeticId): boolean => GILDED[id] !== undefined;

const GOLD_STONE: RGB = [255, 219, 107];

/** A gilded crest's stone colour (its first gem), 0..255 RGB; gold for a crest without one. */
export const crestStoneColor = (id: CrestCosmeticId): RGB => GILDED[id]?.parts.flatMap((part) => part.gems ?? [])[0]?.color ?? GOLD_STONE;
