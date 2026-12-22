import { circle } from "./client-house-crest-geometry.js";

// The waystation crests (owner decision 2026-12-21): devices of the aether
// age, found now and then in a waystation and sold for USD 0.99 each. Drawn
// like every other crest since the insignia redraw (2026-12-22): one line of
// one weight on the 48-unit grid. Their insignia carry a dashed aether
// keyline (client-house-crest-insignia.ts), the mark of a find.

export const AETHER_CREST_DEVICES = {
  // The lost World Engine: a great ring, clamped at four points, round a point of raw aether.
  "crest-world-engine": `${circle(24, 24, 15)}${circle(24, 24, 5)}M24 2V9M24 39V46M2 24H9M39 24H46`,
  // An energy lance raised: the blade of light on its emitter, the grip below, sparks at the tip.
  "crest-aether-lance": "M24 4L28 12V30H20V12ZM14 30H34M24 30V44M18 38H30M10 10L14 14M38 10L34 14",
  // A starship climbing, swept wings and a lit cockpit line.
  "crest-starship": "M24 4C28 10 30 18 30 26L38 34V40L30 36L28 42H20L18 36L10 40V34L18 26C18 18 20 10 24 4ZM24 16V24",
  // A comet: a bright head and three streaks of tail.
  "crest-comet": `${circle(32, 16, 6)}M27 21L8 40M23 15L10 28M33 25L20 38`,
  // A six-sided reactor core round its glowing heart.
  "crest-reactor": `M24 5L40.5 14.5V33.5L24 43L7.5 33.5V14.5Z${circle(24, 24, 6)}`,
  // A nova: a star bursting into light.
  "crest-nova": "M24 4L29.8 17.2L44 18.6L33.2 28L36.4 42L24 34.6L11.6 42L14.8 28L4 18.6L18.2 17.2Z"
} as const;
