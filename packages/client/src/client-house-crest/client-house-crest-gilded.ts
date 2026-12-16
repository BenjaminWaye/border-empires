import type { CrestCosmeticId } from "@border-empires/shared";

import { glint, line, rays, ring, teeth } from "./client-house-crest-shapes.js";
import "./client-house-crest-gilded.css";

// Gilded crests: the paid House crests (USD 0.99 each, docs/cosmetics.md
// "Paid crests"). Each is struck in polished gold, catches a sweep of light
// every few seconds, and has a motion of its own: the orrery's moons orbit,
// the storm cog turns and its bolt flashes, the dire wolf's eyes burn.
//
// What a rival must still read is untouched: the crest sits in the same place
// as a free crest's, inside the emblem, on the House colour, never bigger.
//
// Each crest is split into `still` and `moving` parts (both in the
// silhouette, drawn in gold) and `glow` (small lit details on top, not part
// of the silhouette). The silhouette alone, in currentColor, is what the map
// stitches on muster flags (crestSilhouette, via CREST_GLYPHS).

type GildedArt = { readonly still: string; readonly moving: string; readonly glow: string; /** What it does, for the shop. */ readonly motion: string };

const anim = (name: string, body: string, extra = ""): string => `<g class="crest-anim ${name}"${extra}>${body}</g>`;

const ember = (cx: number, cy: number, delay: number, fill: string): string =>
  `<circle class="crest-anim crest-ember" cx="${cx}" cy="${cy}" r="0.75" fill="${fill}" style="--crest-d:${delay}s"/>`;

const PHOENIX_BODY = "M12 4.2c1.3 0 2.1 1 2 2.2l-0.6 2.6 2.2-1.6C17.6 5.4 19.6 3 22.6 2.2c-0.4 2.4-1.4 4.4-2.8 5.8 1.4-0.2 2.4 0 3.2 0.4-1.4 1.6-3.2 2.6-5 2.8 0.8 0.6 1.2 1.2 1.4 2-2.2 0.4-4-0.2-5.4-1l-0.6 2.6c1.6 0.8 2.6 2.4 2.6 4.2-1-0.8-2-1.2-3-1.2 0.4 1 0.4 2 0 3.2-0.4-1.2-1-2-1-2s-0.6 0.8-1 2c-0.4-1.2-0.4-2.2 0-3.2-1 0-2 0.4-3 1.2 0-1.8 1-3.4 2.6-4.2l-0.6-2.6c-1.4 0.8-3.2 1.4-5.4 1 0.2-0.8 0.6-1.4 1.4-2-1.8-0.2-3.6-1.2-5-2.8 0.8-0.4 1.8-0.6 3.2-0.4C2.8 6.6 1.8 4.6 1.4 2.2c3 0.8 5 3.2 6.8 5.2l2.2 1.6-0.6-2.6c-0.1-1.2 0.7-2.2 2.2-2.2z";
const DRAGON_HEAD = "M6 22.6C5.2 19.6 3.6 17.6 3.8 14.6L1.4 13.4l2.8-0.8L3 10.6l2.6-0.2L5.4 8 7.4 8.6C7.6 7.6 8 7 8.6 6.4L3.2 1.6 10.6 4.6C11.4 4.4 12.2 4.4 13 4.6L10.8 1l4.4 4.2c1 0.4 1.8 1.2 2.6 2.2L22.6 9l-0.4 1.6-5.4-0.2 1.2 1.2 4.6 1.8-1.2 1.6-5-0.6c-1.2 0-2.2 0.8-2.6 2l-1 7.2z";
const WOLF_HEAD = "M5 2.4l4 4.4h6l4-4.4 0.6 7.4 2 4.2-4.4 1.4-1.6 4.6L12 22l-3.6-2-1.6-4.6-4.4-1.4 2-4.2z M7.6 11.2l2.8 1-0.6 1.4z M16.4 11.2l-2.8 1 0.6 1.4z M10.6 17.4h2.8L12 19z";
const WOLF_EYES = "M7.6 11.2l2.8 1-0.6 1.4z M16.4 11.2l-2.8 1 0.6 1.4z";
const LION_FACE = "M12 4.2a7.8 7.8 0 1 0 0.01 0z M12 6c-2.4 0-3.4 1.2-4.4 1.2-0.4 0-0.8 0.4-0.6 1l0.8 4.4c0.4 2.2 1.4 3.6 2.6 4.4l0.4 2.2 1.2 1 1.2-1 0.4-2.2c1.2-0.8 2.2-2.2 2.6-4.4l0.8-4.4c0.2-0.6-0.2-1-0.6-1-1 0-2-1.2-4.4-1.2z";
const LION_FEATURES = "M8.6 10l2.4 0.6-0.6 1.2z M15.4 10l-2.4 0.6 0.6 1.2z M10.2 13.4h3.6L12 15.6z";
const STORM_DISC = "M12 3.4a8.6 8.6 0 1 0 0.01 0z M13.8 5.2L8.4 13h3.4l-1.6 5.8 5.8-7.8h-3.4l2.2-5.8z";
const STORM_BOLT = "M13.8 5.2L8.4 13h3.4l-1.6 5.8 5.8-7.8h-3.4l2.2-5.8z";
const SERPENT = `<path d="M15.2 4.4A7.6 7.6 0 1 1 7 5.4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><path d="M17.4 7.4l2.2-4.6 0.6 2.6 2.4-0.2z"/><path fill-rule="evenodd" d="M3.4 6.6C4 3.6 6.6 1.6 9.6 2.2l3.4 1.4-2.4 1 2.6 1.2-3.6 0.8C8.4 7.6 7.4 8.6 6.6 9.6z M7.6 4.2a0.9 0.9 0 1 0 0.01 0z"/>`;

const GILDED: Partial<Record<CrestCosmeticId, GildedArt>> = {
  // Rises on its own fire: the crown flame flickers and embers drift up from the tail.
  "crest-phoenix": {
    still: `<path d="${PHOENIX_BODY}"/>`,
    moving: anim("crest-flicker", `<path d="M12 0.6l1.4 2.8h-2.8z"/>`),
    glow: ember(11.2, 21.4, 0, "#ffd37a") + ember(12.8, 21.8, 0.9, "#ff9a3c") + ember(12, 20.6, 1.7, "#ffe9a8"),
    motion: "Its crown flame flickers, and embers rise from its tail."
  },
  // Its eye smoulders and sparks spit from its jaws.
  "crest-dragon": {
    still: `<path d="${DRAGON_HEAD}"/>`,
    moving: "",
    glow: anim("crest-pulse", `<path d="M12.6 8.3l3 0.5-2 1.3z" fill="#ffcf4a"/>`) +
      `<circle class="crest-anim crest-spark" cx="20.4" cy="11.6" r="0.7" fill="#ffb347"/>` +
      `<circle class="crest-anim crest-spark" cx="20.4" cy="11.6" r="0.55" fill="#ffe7a0" style="--crest-d:0.7s"/>`,
    motion: "Its eye smoulders, and sparks spit from its jaws."
  },
  // Ice-white eyes that burn and dim.
  "crest-wolf": {
    still: `<path fill-rule="evenodd" d="${WOLF_HEAD}"/>`,
    moving: "",
    glow: anim("crest-pulse", `<path d="${WOLF_EYES}" fill="#d6f4ff"/>`),
    motion: "Its ice-white eyes burn and dim."
  },
  // The mane blazes round, slowly, like the sun it is.
  "crest-sun-lion": {
    still: `<path fill-rule="evenodd" d="${LION_FACE}"/><path d="${LION_FEATURES}"/>${line("M10.4 17.2L12 16l1.6 1.2", 1)}`,
    moving: anim("crest-spin", `<path d="${rays(12, 12, 7.4, 11.6, 16, 0.22, 11)}"/>`),
    glow: "",
    motion: "Its blazing mane turns, slow as the sun."
  },
  // The corona turns, and a diamond-ring flare blazes at the moon's edge.
  "crest-eclipse": {
    still: `<path fill-rule="evenodd" d="M12 4.4a7.6 7.6 0 1 0 0.01 0z M14.2 6.4a5.6 5.6 0 1 1 -0.01 0z"/>`,
    moving: anim("crest-spin-back", `<path d="${rays(12, 12, 7.4, 11.6, 12, 0.22)}"/>`),
    glow: anim("crest-twinkle", `<path d="${glint(19.1, 9.3, 3.4)}" fill="#fffbe6"/>`),
    motion: "The corona turns, and a diamond-ring flare blazes at the moon's edge."
  },
  // A working orrery: two moons on their rings, at their own speeds.
  "crest-orrery": {
    still: `${ring(12, 12, 9.6, 1.8)}<ellipse cx="12" cy="12" rx="9.6" ry="3.6" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="3.8"/>`,
    moving: anim("crest-orbit", `<circle cx="12" cy="2.4" r="2.2"/>`) + anim("crest-orbit-fast", `<circle cx="12" cy="5.6" r="1.4"/>`),
    glow: "",
    motion: "Two moons orbit on their brass rings, each at its own speed."
  },
  // The great cog turns; now and then the bolt at its heart strikes white.
  "crest-storm-cog": {
    still: `<path fill-rule="evenodd" d="${STORM_DISC}"/>`,
    moving: anim("crest-spin", teeth(12, 12, 8, 11.6, 10, 2.6)),
    glow: anim("crest-flash", `<path d="${STORM_BOLT}" fill="#fff8d0"/>`),
    motion: "The great cog turns, and the bolt at its heart strikes white."
  },
  // Forever chasing its own tail, its eye a green spark.
  "crest-ouroboros": {
    still: "",
    moving: anim("crest-spin", SERPENT),
    glow: anim("crest-spin", `<circle cx="7.6" cy="4.2" r="0.9" fill="#9dff8a"/>`),
    motion: "It turns forever, chasing its own tail, its eye a green spark."
  }
};

/** What a gilded crest does, in a sentence for the shop; undefined for a free crest. */
export const gildedCrestMotion = (id: CrestCosmeticId): string | undefined => GILDED[id]?.motion;

/** Whether a crest is drawn gilded (every paid crest is). */
export const isGildedCrest = (id: CrestCosmeticId): boolean => GILDED[id] !== undefined;

/** The plain one-colour silhouette of a gilded crest, for the map's crest atlas and pennant. */
export const gildedCrestSilhouette = (id: CrestCosmeticId): string => {
  const art = GILDED[id];
  return art ? `${art.still}${art.moving}` : "";
};

// Each SVG gets its own gradient ids: an emblem can be on screen many times.
let sequence = 0;

/**
 * Where every crest animation stands now, from the wall clock: the HUD redraws
 * its emblems often, and a fresh SVG starting each motion from zero would
 * stutter. All animations run `var(--crest-t)` into their cycle instead.
 */
const phase = (): number => Date.now() % 3_600_000;

/** A gilded crest as an inline SVG, sized like any crest (.house-crest-glyph). */
export const gildedCrestSvg = (id: CrestCosmeticId): string | undefined => {
  const art = GILDED[id];
  if (!art) return undefined;
  sequence = (sequence + 1) % 1_000_000;
  const g = `crest-gild-${sequence}`;
  const gold = (markup: string): string => markup.split("currentColor").join(`url(#${g}-a)`);
  const silhouette = `${art.still}${art.moving}`.replace(/ class="[^"]*"/g, "");
  return `<svg class="house-crest-glyph is-gilded" viewBox="0 0 24 24" fill="url(#${g}-a)" aria-hidden="true" focusable="false" style="--crest-t:-${phase()}ms">` +
    `<defs><linearGradient id="${g}-a" x1="0" y1="1" x2="0" y2="23" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0" stop-color="#fff5c8"/><stop offset="0.36" stop-color="#f5c754"/><stop offset="0.64" stop-color="#b27718"/><stop offset="1" stop-color="#f7d67c"/></linearGradient>` +
    `<linearGradient id="${g}-s" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
    `<mask id="${g}-m" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><g fill="#fff" color="#fff">${silhouette}</g></mask></defs>` +
    `${gold(art.still)}${gold(art.moving)}${art.glow}` +
    `<g mask="url(#${g}-m)"><g transform="skewX(-20)"><rect class="crest-anim crest-sweep" x="-8" y="-2" width="7" height="28" fill="url(#${g}-s)"/></g></g>` +
    `</svg>`;
};
