import { describe, expect, it } from "vitest";

import { fortSkinWallColor, type FortTier } from "./fort-skin-meshes.js";

const channel = (hex: string, offset: number): number => {
  const v = parseInt(hex.slice(1 + offset, 3 + offset), 16) / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string): number => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 2) + 0.0722 * channel(hex, 4);
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

const TIERS: readonly FortTier[] = ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"];

describe("Void Legion fort tiers", () => {
  // Regression (PR #3332 review): the Palisade, Fort and Thunder Bastion were all
  // near-black (#1c1a18, #15181d, #0b0c10), so a rival could not read a skinned
  // House's fort strength: a paid look hid defence. Every pair must differ.
  it("keeps every fort tier's plate visibly brighter or darker than every other", () => {
    for (const [i, a] of TIERS.entries()) {
      for (const b of TIERS.slice(i + 1)) {
        expect(contrast(fortSkinWallColor("void-legion", a), fortSkinWallColor("void-legion", b)), `${a} vs ${b}`).toBeGreaterThan(1.3);
      }
    }
  });
});
