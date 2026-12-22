import { WAYSTATION_DROP_COSMETIC_IDS, type CrestCosmeticId } from "@border-empires/shared";

import { AETHER_CREST_DEVICES } from "./client-house-crest-aether-art.js";
import { circle, gear, polygon, star } from "./client-house-crest-geometry.js";

// House crest devices (docs/cosmetics.md "House crests"), redrawn as
// aether-age insignia (owner decision 2026-12-22). Every device is path data
// on one 48-unit grid, drawn as one unfilled line of one weight with mitred
// corners -- no fills, no second weight -- so the whole set reads as one
// family, and each still reads at 20 px. The insignia round it (the
// cut-corner field in the House colour) is client-house-crest-insignia.ts.

export const CREST_DEVICES: Record<CrestCosmeticId, string> = {
  // Free crests (every account owns them).
  "crest-cog": `${gear(24, 24, 19, 14.5, 8)}${polygon(24, 24, 6, 6)}`,
  "crest-anchor": `M24 9V41M16 15H32${circle(24, 6, 3)}M9 29C10 37 16 41 24 41C32 41 38 37 39 29M5 32L9 28L13 32M35 32L39 28L43 32`,
  "crest-tower": "M24 8L31 40H17ZM13 44H35M24 8V3M21 26H27M12 10A13 13 0 0 0 12 24M36 10A13 13 0 0 1 36 24M7 6A19 19 0 0 0 7 28M41 6A19 19 0 0 1 41 28",
  "crest-lighthouse": "M24 6L32 18L24 30L16 18ZM24 13V23M19 18H29M20 30L18 44H30L28 30M5 13L13 16M5 23L13 20M43 13L35 16M43 23L35 20",
  "crest-airship": "M5 29L15 20H33L44 27L33 33H15ZM15 20L21 12H29L32 20M30 26H37M1 25H7M1 31H7",
  "crest-spanners": "M9 39L33 15M30 8L40 18M36 12L44 4M39 39L15 15M18 8L8 18M12 12L4 4",
  "crest-gear-wing": `${gear(16, 26, 12, 9, 6)}${circle(16, 26, 3)}M26 20L46 10L40 20L46 22L36 28L42 30L26 34`,
  "crest-key": `${polygon(13, 24, 9, 6, 0)}${circle(13, 24, 2.5)}M22 24H45M37 24V33M43 24V30`,
  "crest-compass": `${circle(24, 24, 19)}M24 5L27.5 20.5L43 24L27.5 27.5L24 43L20.5 27.5L5 24L20.5 20.5Z`,
  // A tall mantle and tentacles that sweep out and curl back: a kraken, not a jellyfish.
  "crest-kraken": "M16 25C13 15 17 5 24 5C31 5 35 15 32 25ZM20 17V19M28 17V19M17 25C12 29 6 27 5 21C4 17 8 15 10 18M21 26C21 35 15 41 9 40C6 39 6 36 9 35M27 26C27 35 33 41 39 40C42 39 42 36 39 35M31 25C36 29 42 27 43 21C44 17 40 15 38 18",
  "crest-stag": "M24 44L18 33L16 23L24 27L32 23L30 33ZM18 25L10 11M14 18L5 15M12 14L14 4M30 25L38 11M34 18L43 15M36 14L34 4",
  "crest-hammer": "M9 9H31V20H9ZM31 12H40V17H31M20 20V45M16 45H24",
  // Prism crests (USD 0.99 each): drawn the same way; the insignia adds the foil (client-house-crest-prism.ts).
  "crest-phoenix": "M24 14L28 24L24 38L20 24ZM21 21L4 5L9 18L3 17L12 26L21 27M27 21L44 5L39 18L45 17L36 26L27 27M24 38L19 46M24 38L29 46M24 14V8L28 11",
  // One bold head, swept horn and open jaws: the old head's scales were a smudge at 20 px.
  "crest-dragon": "M8 44L14 30L10 22L22 20L30 10L27 2L37 10L40 18L46 24L34 26L44 32H30L22 44ZM30 19H33",
  "crest-wolf": "M24 43L11 30L9 7L19 18H29L39 7L37 30ZM16 25L21 27M32 25L27 27M21 34L24 37L27 34",
  // Eight rays, not twelve, round a plain face: the busier mane read as a cog at 20 px.
  "crest-sun-lion": `${star(24, 24, 22, 16, 8)}M24 14L32 20L30 31L24 35L18 31L16 20ZM21 23V25M27 23V25`,
  "crest-eclipse": `${circle(24, 24, 13)}M30 13A11 11 0 1 0 30 35A14 14 0 0 1 30 13ZM24 3V7M24 41V45M3 24H7M41 24H45M9 9L12 12M36 36L39 39M39 9L36 12M9 39L12 36`,
  "crest-orrery": `${circle(24, 24, 5)}M5.3 31.2C1.5 23 14 11.5 29 8.2C44 5 47 11 42.7 16.8M42.7 16.8C46.5 25 34 36.5 19 39.8C4 43 1 37 5.3 31.2${circle(42.7, 16.8, 2.5)}${circle(5.3, 31.2, 2.5)}`,
  "crest-storm-cog": `${gear(24, 24, 21, 16.5, 10)}M27 10L17 26H25L21 38L31 22H23Z`,
  "crest-ouroboros": `${polygon(24, 26, 16, 8, -67.5)}${polygon(24, 26, 10, 8, -67.5)}M19 6L29 6L24 13Z`,
  // Waystation crests (USD 0.99 each, or found in a waystation).
  ...AETHER_CREST_DEVICES
};

/** The eight Prism crests, foil-edged in the insignia (they were the gilded relic crests until 2026-12-22). */
export const PRISM_CREST_IDS: readonly CrestCosmeticId[] = [
  "crest-phoenix", "crest-dragon", "crest-wolf", "crest-sun-lion", "crest-eclipse", "crest-orrery", "crest-storm-cog", "crest-ouroboros"
];

/** How a crest's insignia is finished: a free crest plainly, a waystation find with a dashed aether keyline, a Prism crest with a foil edge. */
export type CrestTier = "free" | "found" | "prism";

export const isPrismCrest = (id: CrestCosmeticId): boolean => PRISM_CREST_IDS.includes(id);

export const crestTier = (id: CrestCosmeticId): CrestTier =>
  isPrismCrest(id) ? "prism" : (WAYSTATION_DROP_COSMETIC_IDS as readonly string[]).includes(id) ? "found" : "free";
