// @vitest-environment happy-dom
import { CREST_COSMETIC_IDS, FREE_CREST_COSMETIC_IDS, PAID_CREST_COSMETIC_IDS, isWaystationDropCosmetic, type CrestCosmeticId, type PlayerCosmeticSelection } from "@border-empires/shared";
import { describe, expect, it, vi } from "vitest";

import { CREST_GLYPHS, crestSvg } from "./client-house-crest-art.js";
import { gildedCrestMotion, isGildedCrest } from "./client-house-crest-gilded.js";
import { GILDED } from "./client-house-crest-gilded-art.js";
import { availableCrests, crestFor, crestLabel, emblemFaceHtml, emblemInitial } from "./client-house-crest.js";
import { crestPickerHtml, pickedCrest } from "./client-crest-picker.js";

// The eight relic crests (owner request 2026-12-15). The six waystation crests
// (owner decision 2026-12-21) are also paid, but drawn plain.
const GILDED_IDS: readonly CrestCosmeticId[] = ["crest-phoenix", "crest-dragon", "crest-wolf", "crest-sun-lion", "crest-eclipse", "crest-orrery", "crest-storm-cog", "crest-ouroboros"];
const WAYSTATION_IDS: readonly CrestCosmeticId[] = ["crest-world-engine", "crest-aether-lance", "crest-starship", "crest-comet", "crest-reactor", "crest-nova"];

const state = (entries: Array<[string, PlayerCosmeticSelection]> = []) => ({ playerCosmetics: new Map(entries) });

describe("House crest art", () => {
  it("draws every crest in the catalogue, and nothing else", () => {
    expect(Object.keys(CREST_GLYPHS).sort()).toEqual([...CREST_COSMETIC_IDS].sort());
  });

  it("draws free and waystation crests as a single currentColor SVG, so the emblem's text colour paints it on the House colour", () => {
    for (const id of [...FREE_CREST_COSMETIC_IDS, ...WAYSTATION_IDS]) {
      const host = document.createElement("span");
      host.innerHTML = crestSvg(id);
      const svg = host.querySelector("svg");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg?.getAttribute("fill")).toBe("currentColor");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      expect(crestSvg(id)).not.toMatch(/#[0-9a-f]{3,6}/i);
    }
  });
});

describe("waystation crests", () => {
  it("are the paid crests that are not gilded, each found in waystations", () => {
    expect([...PAID_CREST_COSMETIC_IDS].sort()).toEqual([...GILDED_IDS, ...WAYSTATION_IDS].sort());
    for (const id of WAYSTATION_IDS) {
      expect(isWaystationDropCosmetic(id)).toBe(true);
      expect(isGildedCrest(id)).toBe(false);
      expect(gildedCrestMotion(id)).toBeUndefined();
      expect(crestSvg(id)).not.toContain("is-gilded");
    }
  });

  it("gives each its own device, unlike any other crest's", () => {
    const glyphs = CREST_COSMETIC_IDS.map((id) => CREST_GLYPHS[id]);
    expect(new Set(glyphs).size).toBe(glyphs.length);
    for (const id of WAYSTATION_IDS) expect(CREST_GLYPHS[id].length).toBeGreaterThan(40);
  });
});

describe("gilded (paid) crests", () => {
  it("draws every gilded crest gilded and moving, and no free one", () => {
    for (const id of GILDED_IDS) {
      expect(isGildedCrest(id)).toBe(true);
      expect(gildedCrestMotion(id)).toBeTruthy();
      const host = document.createElement("span");
      host.innerHTML = crestSvg(id);
      const glyph = host.firstElementChild;
      expect(glyph?.classList.contains("house-crest-glyph")).toBe(true);
      expect(glyph?.classList.contains("is-gilded")).toBe(true);
      expect(glyph?.getAttribute("data-crest")).toBe(id);
      expect(glyph?.getAttribute("aria-hidden")).toBe("true");
      // The flat gold, shown until the relic is cast (or for good without a canvas).
      expect(glyph?.querySelector("svg.crest-gilt linearGradient")).not.toBeNull();
      expect(glyph?.querySelector("svg.crest-gilt")?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(glyph?.querySelector(".crest-fx .crest-sweep")).not.toBeNull();
      expect(glyph?.querySelectorAll(".crest-anim").length).toBeGreaterThan(1);
    }
    for (const id of FREE_CREST_COSMETIC_IDS) {
      expect(isGildedCrest(id)).toBe(false);
      expect(crestSvg(id)).not.toContain("is-gilded");
    }
  });

  it("carries one relic layer per part, each in its part's motion", () => {
    for (const id of GILDED_IDS) {
      const parts = GILDED[id]!.parts;
      const host = document.createElement("span");
      host.innerHTML = crestSvg(id);
      const relics = Array.from(host.querySelectorAll(".crest-relic"));
      expect(relics.map((relic) => relic.getAttribute("data-relic"))).toEqual(parts.map((_, index) => `${id}-${index}`));
      relics.forEach((relic, index) => {
        const spin = parts[index]!.spin;
        if (spin) expect(relic.parentElement?.classList.contains(spin.cls)).toBe(true);
        else expect(relic.parentElement?.classList.contains("crest-anim")).toBe(false);
      });
    }
  });

  it("sets a stone in every gilded crest", () => {
    for (const id of GILDED_IDS) expect(GILDED[id]!.parts.some((part) => (part.gems ?? []).length > 0)).toBe(true);
  });

  it("gives each drawing its own gradient ids, since one emblem can be on screen many times", () => {
    const ids = (markup: string): string[] => Array.from(markup.matchAll(/ id="([^"]+)"/g), (match) => match[1]!);
    const first = ids(crestSvg("crest-orrery"));
    const second = ids(crestSvg("crest-orrery"));
    expect(first.length).toBeGreaterThan(0);
    for (const id of first) expect(second).not.toContain(id);
  });

  it("starts its motions from the wall clock, so a redrawn emblem does not jump", () => {
    vi.spyOn(Date, "now").mockReturnValue(3_600_000 * 5 + 1234);
    expect(crestSvg("crest-storm-cog")).toContain('style="--crest-t:-1234ms"');
    vi.restoreAllMocks();
  });

  it("stitches a plain one-colour silhouette of each paid crest on the map", () => {
    for (const id of PAID_CREST_COSMETIC_IDS) {
      const glyph = CREST_GLYPHS[id];
      expect(glyph.length).toBeGreaterThan(20);
      expect(glyph).not.toMatch(/#[0-9a-f]{3,6}|url\(/i);
    }
  });
});

describe("emblem face", () => {
  it("shows the crest when a House has one and its letter otherwise", () => {
    const s = state([["p1", { crest: "crest-anchor" }], ["p2", { musterFlag: "flag-high-noble" }]]);
    expect(crestFor(s, "p1")).toBe("crest-anchor");
    expect(crestFor(s, "p2")).toBeUndefined();
    expect(crestFor(s, undefined)).toBeUndefined();
    expect(emblemFaceHtml("H", crestFor(s, "p1"))).toContain("<svg");
    expect(emblemFaceHtml("H", crestFor(s, "p2"))).toBe("H");
    expect(emblemFaceHtml("<", undefined)).toBe("&lt;");
  });

  it("takes the initial from the House name", () => {
    expect(emblemInitial("  harrow")).toBe("H");
    expect(emblemInitial("")).toBe("?");
  });

  it("names each crest", () => {
    expect(crestLabel("crest-gear-wing")).toBe("Gear-wing");
  });
});

describe("crest picker", () => {
  it("offers the letter and every free crest even before the server lists what the account owns", () => {
    expect(availableCrests({ ownedCosmetics: [] })).toEqual([...FREE_CREST_COSMETIC_IDS]);
    const host = document.createElement("div");
    host.innerHTML = crestPickerHtml({ color: "#123456", initial: "H", selected: "crest-key", available: availableCrests({ ownedCosmetics: [] }), disabled: false, attr: "data-profile-edit-crest" });
    const buttons = Array.from(host.querySelectorAll<HTMLButtonElement>("[data-profile-edit-crest]"));
    expect(buttons.map((b) => b.getAttribute("data-profile-edit-crest"))).toEqual(["", ...FREE_CREST_COSMETIC_IDS]);
    // No shop on offer (the apps, guests): no paid crest, no price.
    expect(host.querySelector(".is-for-sale")).toBeNull();
    expect(host.textContent).not.toContain("$");
    expect(host.querySelector('[aria-pressed="true"]')?.getAttribute("data-profile-edit-crest")).toBe("crest-key");
    expect(host.querySelector<HTMLElement>(".crest-pick-emblem")?.style.background).toContain("#123456");
  });

  it("lets an account pick a paid crest it bought", () => {
    const available = availableCrests({ ownedCosmetics: ["crest-phoenix"] });
    expect(available).toContain("crest-phoenix");
    expect(available).not.toContain("crest-dragon");
    const host = document.createElement("div");
    host.innerHTML = crestPickerHtml({ color: "#123456", initial: "H", selected: undefined, available, forSale: ["crest-dragon"], disabled: false, attr: "data-profile-edit-crest" });
    expect(host.querySelector('[data-profile-edit-crest="crest-phoenix"]')).not.toBeNull();
    expect(host.querySelector('[data-profile-edit-crest="crest-dragon"]')).toBeNull();
  });

  it("lets an account pick a waystation crest it found or bought, drawn plain", () => {
    const available = availableCrests({ ownedCosmetics: ["crest-starship"] });
    expect(available).toContain("crest-starship");
    const host = document.createElement("div");
    host.innerHTML = crestPickerHtml({ color: "#123456", initial: "H", selected: "crest-starship", available, disabled: false, attr: "data-profile-edit-crest" });
    const pick = host.querySelector('[data-profile-edit-crest="crest-starship"]');
    expect(pick?.getAttribute("aria-pressed")).toBe("true");
    expect(pick?.querySelector("svg.house-crest-glyph")).not.toBeNull();
    expect(pick?.querySelector(".is-gilded")).toBeNull();
  });

  it("shows paid crests for sale locked, priced, and opening the shop on that crest instead of picking it", () => {
    const host = document.createElement("div");
    host.innerHTML = crestPickerHtml({ color: "#123456", initial: "H", selected: undefined, available: availableCrests({ ownedCosmetics: [] }), forSale: PAID_CREST_COSMETIC_IDS, disabled: true, attr: "data-profile-edit-crest" });
    const locked = Array.from(host.querySelectorAll<HTMLButtonElement>(".crest-pick.is-for-sale"));
    expect(locked.map((b) => b.dataset.cosmeticShopOpen)).toEqual([...PAID_CREST_COSMETIC_IDS]);
    for (const button of locked) {
      expect(button.hasAttribute("data-profile-edit-crest")).toBe(false);
      expect(button.querySelector(".crest-pick-price")?.textContent).toBe("$0.99");
      // Buying stays open when this contest's crest change is spent.
      expect(button.disabled).toBe(false);
      expect(pickedCrest(button, "data-profile-edit-crest")).toBeUndefined();
    }
  });

  it("reads the picked crest, null for the letter, and ignores anything else", () => {
    const button = (value: string | null): HTMLElement => {
      const el = document.createElement("button");
      if (value !== null) el.setAttribute("data-profile-edit-crest", value);
      return el;
    };
    expect(pickedCrest(button("crest-stag"), "data-profile-edit-crest")).toBe("crest-stag");
    expect(pickedCrest(button(""), "data-profile-edit-crest")).toBeNull();
    expect(pickedCrest(button("flag-high-noble"), "data-profile-edit-crest")).toBeUndefined();
    expect(pickedCrest(button(null), "data-profile-edit-crest")).toBeUndefined();
    expect(pickedCrest(null, "data-profile-edit-crest")).toBeUndefined();
  });
});
