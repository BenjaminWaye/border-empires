import type { CrestCosmeticId } from "@border-empires/shared";

// The Prism crests' finish (owner decision 2026-12-22; they were the gilded
// relic crests): a foil edge in aether cyan, violet and gold that slowly
// turns, the device stroked in the same foil under a white core, and a soft
// glow. The House colour still fills the insignia. Under
// prefers-reduced-motion the foil holds still.

/** The foil's colours, in order round its gradient. */
export const PRISM_FOIL = ["#7fe6ff", "#b48cff", "#ffd27a", "#7fe6ff"] as const;

/** One turn of the foil, in seconds. */
const FOIL_TURN_S = 6;

/** The aether cyan that marks anything premium or found: the Prism crests on the 2D pennant, the found crests' keyline. */
export const AETHER_CYAN = "#7fe6ff";

// Each SVG gets its own ids: an emblem can be on screen many times at once.
let sequence = 0;

const reducedMotion = (): boolean =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The foil gradient and the glow filter for one Prism insignia, and their
 * ids. The turn starts from the wall clock, so an emblem the HUD redraws
 * carries on where the old one was instead of jumping back.
 */
export const prismDefs = (): { defs: string; foil: string; glow: string } => {
  sequence = (sequence + 1) % 1_000_000;
  const foil = `crest-foil-${sequence}`;
  const glow = `crest-glow-${sequence}`;
  const phase = ((Date.now() % (FOIL_TURN_S * 1000)) / 1000).toFixed(2);
  const turn = reducedMotion() ? "" :
    `<animateTransform attributeName="gradientTransform" type="rotate" from="0 .5 .5" to="360 .5 .5" dur="${FOIL_TURN_S}s" begin="-${phase}s" repeatCount="indefinite"/>`;
  const stops = PRISM_FOIL.map((colour, i) => `<stop offset="${(i / (PRISM_FOIL.length - 1)).toFixed(2)}" stop-color="${colour}"/>`).join("");
  const defs = `<defs><linearGradient id="${foil}" x1="0" y1="0" x2="1" y2="1">${stops}${turn}</linearGradient>` +
    `<filter id="${glow}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.6" result="b"/>` +
    `<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
  return { defs, foil, glow };
};

/** Each Prism crest's accent: the burst behind it when it takes a tile (client-crest-moments). */
const ACCENT: Partial<Record<CrestCosmeticId, readonly [number, number, number]>> = {
  "crest-phoenix": [255, 106, 120],
  "crest-dragon": [255, 179, 71],
  "crest-wolf": [127, 208, 255],
  "crest-sun-lion": [255, 210, 122],
  "crest-eclipse": [180, 140, 255],
  "crest-orrery": [127, 168, 255],
  "crest-storm-cog": [127, 230, 255],
  "crest-ouroboros": [94, 224, 143]
};

/** A Prism crest's accent colour, 0..255 RGB; aether cyan for any other crest. */
export const prismAccent = (id: CrestCosmeticId): readonly [number, number, number] => ACCENT[id] ?? [127, 230, 255];
