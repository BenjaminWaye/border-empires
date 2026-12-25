import { CREST_COSMETIC_IDS, WAYSTATION_DROP_COSMETIC_IDS } from "@border-empires/shared";
import { DataTexture } from "three";
import { describe, expect, it } from "vitest";

import { isPrismCrest } from "../client-house-crest/client-house-crest-art.js";
import { BANNER_CREST_ORDER, bannerCrestIndex, createBannerCrestAtlas, CREST_ATLAS_COLUMNS, FIRST_PRISM_CREST_INDEX, CREST_ATLAS_ROWS, crestAtlasCell, fillCrestAtlasCells } from "./muster-banner-crest-atlas.js";
import { createMusterBannerClothMaterials } from "./muster-banner-cloth-material.js";

const PRISM_IDS = CREST_COSMETIC_IDS.filter(isPrismCrest);
const WAYSTATION_CRESTS = CREST_COSMETIC_IDS.filter((id) => (WAYSTATION_DROP_COSMETIC_IDS as readonly string[]).includes(id));

describe("banner crest atlas", () => {
  it("gives every crest its own cell and keeps 0 for no crest", () => {
    expect(bannerCrestIndex(undefined)).toBe(0);
    const cells = new Set<string>();
    for (const id of CREST_COSMETIC_IDS) {
      const { column, row } = crestAtlasCell(bannerCrestIndex(id));
      expect(column).toBeGreaterThanOrEqual(0);
      expect(column).toBeLessThan(CREST_ATLAS_COLUMNS);
      expect(row).toBeLessThan(CREST_ATLAS_ROWS);
      cells.add(`${column},${row}`);
    }
    expect(cells.size).toBe(CREST_COSMETIC_IDS.length);
  });

  it("falls back to an empty atlas without a DOM, so a flag keeps its device", () => {
    expect(createBannerCrestAtlas().texture).toBeInstanceOf(DataTexture);
  });

  it("samples the atlas in the cloth shader in place of the device", () => {
    const { cloth } = createMusterBannerClothMaterials();
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>" };
    cloth.onBeforeCompile(shader as never, undefined as never);
    expect(shader.uniforms.uBannerCrests?.value).toBeDefined();
    expect(shader.vertexShader).toContain("vBannerCrest = aBannerCrest;");
    expect(shader.fragmentShader).toContain("bannerCrest(deviceP, vBannerCrest)");
    expect(shader.fragmentShader).toContain("device = mix(device, crestTexel.x, hasCrest);");
  });

  // Review finding (PR #3022): the device was hidden as soon as a crest index
  // was set, so a flag showed a blank patch until the atlas loaded, and for
  // good if an image failed. A crest now shows only once its cell has loaded.
  it("keeps the device until the crest's atlas cell has loaded", () => {
    const { cloth } = createMusterBannerClothMaterials();
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>" };
    cloth.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("float hasCrest = step(0.5, vBannerCrest) * step(0.5, crestTexel.z);");
    expect(shader.fragmentShader).toContain("float loaded = texture2D(uBannerCrests, centre).b;");
  });

  const compiledFragment = (): string => {
    const { cloth } = createMusterBannerClothMaterials();
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>" };
    cloth.onBeforeCompile(shader as never, undefined as never);
    return shader.fragmentShader;
  };

  // Seen 2026-12-16 in the real renderer: a Phoenix flag showed a speckle of
  // other crests' edges. The crest index varying arrived as 12.9999 for 13, so
  // a crest at the start of an atlas row (Airship, Compass, Phoenix, Eclipse)
  // was looked up in the row above, at the far right. The cell is rounded now.
  it("rounds the crest index before finding its atlas cell", () => {
    const fragment = compiledFragment();
    expect(fragment).toContain("float cell = floor(max(crest - 1.0, 0.0) + 0.5);");
    expect(fragment).not.toContain("float cell = max(crest - 1.0, 0.0);");
  });

  it("stitches Prism crests, and only them, in shimmering prism thread", () => {
    expect(FIRST_PRISM_CREST_INDEX).toBe(bannerCrestIndex(PRISM_IDS[0]));
    for (const id of PRISM_IDS) expect(bannerCrestIndex(id)).toBeGreaterThanOrEqual(FIRST_PRISM_CREST_INDEX);
    expect(bannerCrestIndex("crest-hammer")).toBeLessThan(FIRST_PRISM_CREST_INDEX);
    const fragment = compiledFragment();
    expect(fragment).toContain(`float prism = hasCrest * step(${FIRST_PRISM_CREST_INDEX}.0 - 0.5, vBannerCrest);`);
    expect(fragment).toContain("vec3 crestThread = mix(BANNER_CREST_THREAD, prismThread, prism);");
    expect(fragment).toContain("diffuseColor.rgb = mix(diffuseColor.rgb, crestThread, device * hasCrest);");
    expect(fragment).not.toMatch(/gilded|bannerCrestGem/);
  });

  // The waystation crests are paid but not Prism: they follow the Prism ones in
  // the catalogue, yet must stitch in pale thread like a free crest.
  it("stitches the waystation crests in pale thread, below the Prism range", () => {
    expect(WAYSTATION_CRESTS).toHaveLength(6);
    for (const id of WAYSTATION_CRESTS) {
      expect(bannerCrestIndex(id)).toBeGreaterThan(0);
      expect(bannerCrestIndex(id)).toBeLessThan(FIRST_PRISM_CREST_INDEX);
    }
    expect(BANNER_CREST_ORDER.slice(FIRST_PRISM_CREST_INDEX - 1)).toEqual(PRISM_IDS);
    expect([...BANNER_CREST_ORDER].sort()).toEqual([...CREST_COSMETIC_IDS].sort());
  });

  it("paints a cell only for a crest whose image loaded, each as soon as it arrives", async () => {
    const failing = CREST_COSMETIC_IDS[3]!;
    const painted: string[] = [];
    await fillCrestAtlasCells(
      async (id) => (id === failing ? undefined : id),
      (image, cell) => painted.push(`${image}@${cell.column},${cell.row}`)
    );
    expect(painted).toHaveLength(CREST_COSMETIC_IDS.length - 1);
    expect(painted.some((entry) => entry.startsWith(`${failing}@`))).toBe(false);
    const first = crestAtlasCell(1);
    expect(painted).toContain(`${BANNER_CREST_ORDER[0]}@${first.column},${first.row}`);
  });

  it("leaves the cell unpainted when a load throws", async () => {
    const painted: string[] = [];
    await fillCrestAtlasCells(async () => { throw new Error("decode failed"); }, () => painted.push("x"));
    expect(painted).toEqual([]);
  });

  it("lights only a Prism crest's thread, so it shimmers on a dark map", () => {
    const { cloth } = createMusterBannerClothMaterials();
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: "#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <emissivemap_fragment>" };
    cloth.onBeforeCompile(shader as never, undefined as never);
    expect(shader.fragmentShader).toContain("gBannerGlow = prism * prismThread * device");
    expect(shader.fragmentShader).toContain("totalEmissiveRadiance += gBannerGlow;");
  });
});
