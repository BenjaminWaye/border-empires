import { PAID_CREST_COSMETIC_IDS, type CrestCosmeticId } from "@border-empires/shared";

import { GILDED } from "../client-house-crest/client-house-crest-gilded-art.js";
import { bannerCrestIndex } from "./muster-banner-crest-atlas.js";

// The colour of each gilded (paid) crest's stone -- the phoenix's ruby, the
// storm cog's crystal bolt -- for the muster banner's cloth: a gilded crest's
// glint flashes in it and an aura of it glows round the stitching
// (muster-banner-cloth-material.ts). Plain gold for a crest without a stone.

const GOLD: readonly [number, number, number] = [255, 219, 107];

/** A gilded crest's stone colour, 0..255 RGB; gold for a crest with none. */
export const crestGemColor = (id: CrestCosmeticId): readonly [number, number, number] =>
  GILDED[id]?.parts.flatMap((part) => part.gems ?? [])[0]?.color ?? GOLD;

const vec3 = ([r, g, b]: readonly [number, number, number]): string =>
  `vec3(${(r / 255).toFixed(3)}, ${(g / 255).toFixed(3)}, ${(b / 255).toFixed(3)})`;

/** GLSL: `vec3 bannerCrestGem(float crest)`, the stone colour for an `aBannerCrest` value. */
export const bannerCrestGemGlsl = (): string =>
  `vec3 bannerCrestGem(float crest) {\n  float slot = floor(crest + 0.5);\n` +
  PAID_CREST_COSMETIC_IDS.map((id) => `  if (slot == ${bannerCrestIndex(id)}.0) return ${vec3(crestGemColor(id))};\n`).join("") +
  `  return ${vec3(GOLD)};\n}\n`;
