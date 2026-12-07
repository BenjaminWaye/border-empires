import { describe, expect, it } from "vitest";
import { FORT_TIER_LADDER, STRUCTURE_REGISTRY, structureDisplayName } from "@border-empires/shared";
import { structureInfoForKey, type StructureInfoKey } from "../client-map-display.js";

const deps = { formatCooldownShort: (ms: number) => String(ms), prettyToken: (text: string) => text };
describe("current structure names and descriptions", () => {
  it("uses the canonical name for every active registry entry", () => {
    for (const key of Object.keys(STRUCTURE_REGISTRY)) {
      const view = structureInfoForKey(key as StructureInfoKey, deps);
      expect(view.title, key).toBe(structureDisplayName(key));
      expect(view.detail.length, key).toBeGreaterThan(30);
    }
  });
  it("describes Thunder Bastion using its actual defense multiplier", () => {
    const info = structureInfoForKey("THUNDER_BASTION", deps);
    expect(info.detail).toContain(`${FORT_TIER_LADDER.THUNDER_BASTION.defenseMult}x`);
    expect(info.detail).not.toContain("8x");
  });
  it("states each fort tier's perimeter reach and ring strength", () => {
    expect(structureInfoForKey("PALISADE", deps).detail).toContain("up to 1 tile out 1.12x defense");
    expect(structureInfoForKey("FORT", deps).detail).toContain("up to 2 tiles out 1.50x defense");
    expect(structureInfoForKey("TITANIUM_BASTION", deps).detail).toContain("up to 2 tiles out 1.75x defense");
    expect(structureInfoForKey("THUNDER_BASTION", deps).detail).toContain("up to 2 tiles out 2.10x defense");
  });

  it("describes Depot network amplification without the retired flat bonus", () => {
    const info = structureInfoForKey("ANCILLARY_DEPOT", deps);
    expect(info.detail).toContain("Reserve Lattice");
    expect(info.detail).not.toContain("+300");
  });
  it("labels the retired type honestly instead of inviting new construction", () => {
    for (const key of ["WEAPONS_WORKSHOP"] as const) {
      const info = structureInfoForKey(key, deps);
      expect(info.detail).toMatch(/retired/i);
      expect(info.effects.join(" ")).not.toContain("build as many as you like");
    }
  });
});

it("keeps an unrecognized structure from crashing resource-tile details", () => {
  const view = structureInfoForKey("RETIRED_RESOURCE_EXTRACTOR", deps);
  expect(view.title).toBe("Unknown structure");
  expect(view.detail).toContain("Reload");
});
