// @vitest-environment happy-dom
import { CREST_COSMETIC_IDS, FREE_CREST_COSMETIC_IDS, PAID_CREST_COSMETIC_IDS, isWaystationDropCosmetic, type CrestCosmeticId, type PlayerCosmeticSelection } from "@border-empires/shared";
import { describe, expect, it, vi } from "vitest";

import { CREST_DEVICES, crestTier, isPrismCrest, PRISM_CREST_IDS } from "./client-house-crest-art.js";
import { colorLuma, INSIGNIA_FRAME, INSIGNIA_KEYLINE, insigniaInk, insigniaSvg } from "./client-house-crest-insignia.js";
import { availableCrests, crestFor, crestLabel, emblemFaceHtml, emblemInitial } from "./client-house-crest.js";
import { crestPickerHtml, pickedCrest } from "./client-crest-picker.js";

// The eight Prism crests (paid, owner request 2026-12-15; foil-edged since
// 2026-12-22). The six waystation crests (owner decision 2026-12-21) are also
// paid, and marked as finds.
const PRISM_IDS: readonly CrestCosmeticId[] = ["crest-phoenix", "crest-dragon", "crest-wolf", "crest-sun-lion", "crest-eclipse", "crest-orrery", "crest-storm-cog", "crest-ouroboros"];
const WAYSTATION_IDS: readonly CrestCosmeticId[] = ["crest-world-engine", "crest-aether-lance", "crest-starship", "crest-comet", "crest-reactor", "crest-nova"];

const state = (entries: Array<[string, PlayerCosmeticSelection]> = []) => ({ playerCosmetics: new Map(entries) });

const render = (markup: string): HTMLElement => {
  const host = document.createElement("span");
  host.innerHTML = markup;
  return host;
};

describe("House crest devices", () => {
  it("draws every crest in the catalogue, and nothing else", () => {
    expect(Object.keys(CREST_DEVICES).sort()).toEqual([...CREST_COSMETIC_IDS].sort());
  });

  it("gives each crest its own device, as one line of path data on the 48-unit grid", () => {
    const devices = CREST_COSMETIC_IDS.map((id) => CREST_DEVICES[id]);
    expect(new Set(devices).size).toBe(devices.length);
    for (const d of devices) {
      expect(d).toMatch(/^M[-\d. MLHVCAZ]+$/);
      const numbers = Array.from(d.matchAll(/-?\d+(?:\.\d+)?/g), (m) => Number(m[0]));
      expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...numbers)).toBeLessThanOrEqual(48);
    }
  });

  it("sorts every crest into one tier: free, found in a waystation, or Prism", () => {
    for (const id of FREE_CREST_COSMETIC_IDS) expect(crestTier(id)).toBe("free");
    for (const id of WAYSTATION_IDS) {
      expect(isWaystationDropCosmetic(id)).toBe(true);
      expect(crestTier(id)).toBe("found");
    }
    expect([...PRISM_CREST_IDS]).toEqual([...PRISM_IDS]);
    for (const id of PRISM_IDS) expect(crestTier(id)).toBe("prism");
    expect([...PAID_CREST_COSMETIC_IDS].sort()).toEqual([...PRISM_IDS, ...WAYSTATION_IDS].sort());
  });
});

describe("House insignia", () => {
  it("draws a free crest flat: the cut-corner field in the House colour, a faint keyline, one white line", () => {
    for (const id of FREE_CREST_COSMETIC_IDS) {
      const svg = render(insigniaSvg("#3a7bd5", id)).querySelector("svg")!;
      expect(svg.getAttribute("viewBox")).toBe("0 0 64 64");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      expect(svg.classList.contains("is-free")).toBe(true);
      expect(svg.querySelector(`path[d="${INSIGNIA_FRAME}"]`)?.getAttribute("fill")).toBe("#3a7bd5");
      expect(svg.querySelector(`path[d="${INSIGNIA_KEYLINE}"]`)?.getAttribute("stroke-opacity")).toBe("0.28");
      const device = svg.querySelector(".house-insignia-device");
      expect(device?.getAttribute("d")).toBe(CREST_DEVICES[id]);
      expect(device?.getAttribute("fill")).toBe("none");
      expect(device?.getAttribute("stroke")).toBe("#ffffff");
      // No gloss, bevel or shadow.
      expect(svg.innerHTML).not.toMatch(/filter|Gradient|animate/);
    }
  });

  it("marks a waystation find with a dashed aether keyline", () => {
    for (const id of WAYSTATION_IDS) {
      const svg = render(insigniaSvg("#3a7bd5", id)).querySelector("svg")!;
      expect(svg.classList.contains("is-found")).toBe(true);
      const keyline = svg.querySelector(`path[d="${INSIGNIA_KEYLINE}"]`);
      expect(keyline?.getAttribute("stroke")).toBe("#7fe6ff");
      expect(keyline?.getAttribute("stroke-dasharray")).toBeTruthy();
      expect(svg.innerHTML).not.toMatch(/filter|Gradient/);
    }
  });

  it("gives a Prism crest a turning foil edge and a lit device, still on the House colour", () => {
    for (const id of PRISM_IDS) {
      expect(isPrismCrest(id)).toBe(true);
      const svg = render(insigniaSvg("#d23c3c", id)).querySelector("svg")!;
      expect(svg.classList.contains("is-prism")).toBe(true);
      expect(svg.getAttribute("data-crest")).toBe(id);
      const foil = svg.querySelector("linearGradient");
      expect(Array.from(foil?.querySelectorAll("stop") ?? [], (stop) => stop.getAttribute("stop-color"))).toEqual(["#7fe6ff", "#b48cff", "#ffd27a", "#7fe6ff"]);
      expect(foil?.querySelector("animateTransform")?.getAttribute("type")).toBe("rotate");
      expect(svg.querySelector(`path[d="${INSIGNIA_KEYLINE}"]`)?.getAttribute("fill")).toBe("#d23c3c");
      expect(svg.querySelector(`path[d="${INSIGNIA_FRAME}"][stroke^="url(#"]`)).not.toBeNull();
      expect(svg.querySelector(".house-insignia-foil")?.getAttribute("stroke")).toMatch(/^url\(#/);
      expect(svg.querySelector(".house-insignia-device")?.getAttribute("stroke")).toBe("#ffffff");
      expect(svg.querySelector("filter feGaussianBlur")).not.toBeNull();
    }
  });

  it("holds the foil still under prefers-reduced-motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }));
    expect(insigniaSvg("#d23c3c", "crest-dragon")).not.toContain("animateTransform");
    vi.unstubAllGlobals();
  });

  it("gives each drawing its own gradient and filter ids, since one emblem can be on screen many times", () => {
    const ids = (markup: string): string[] => Array.from(markup.matchAll(/ id="([^"]+)"/g), (match) => match[1]!);
    const first = ids(insigniaSvg("#d23c3c", "crest-orrery"));
    const second = ids(insigniaSvg("#d23c3c", "crest-orrery"));
    expect(first).toHaveLength(2);
    for (const id of first) expect(second).not.toContain(id);
  });

  it("starts the foil's turn from the wall clock, so a redrawn emblem does not jump", () => {
    vi.spyOn(Date, "now").mockReturnValue(6_000 * 1000 + 1234);
    expect(insigniaSvg("#d23c3c", "crest-storm-cog")).toContain('begin="-1.23s"');
    vi.restoreAllMocks();
  });

  it("inks the device dark on a very light House colour, white otherwise", () => {
    expect(colorLuma("#ffffff")).toBeCloseTo(1);
    expect(insigniaInk("#f4f0e0")).not.toBe("#ffffff");
    for (const color of ["#d23c3c", "#3a7bd5", "#e0b030", "#46a35a", "#9b59b6", "rgb(1,2,3)"]) expect(insigniaInk(color)).toBe("#ffffff");
  });

  it("keeps a hostile colour out of the markup", () => {
    expect(insigniaSvg('#fff" onload="x', "crest-cog")).not.toContain('"x');
  });
});

describe("emblem face", () => {
  it("shows the crest when a House has one and its letter otherwise", () => {
    const s = state([["p1", { crest: "crest-anchor" }], ["p2", { musterFlag: "flag-high-noble" }]]);
    expect(crestFor(s, "p1")).toBe("crest-anchor");
    expect(crestFor(s, "p2")).toBeUndefined();
    expect(crestFor(s, undefined)).toBeUndefined();
    const crested = render(emblemFaceHtml("H", crestFor(s, "p1"), "#3a7bd5"));
    expect(crested.querySelector("svg.house-insignia .house-insignia-device")?.getAttribute("d")).toBe(CREST_DEVICES["crest-anchor"]);
    expect(crested.textContent).toBe("");
    const lettered = render(emblemFaceHtml("H", crestFor(s, "p2"), "#3a7bd5"));
    expect(lettered.querySelector("svg.house-insignia")).not.toBeNull();
    expect(lettered.querySelector(".house-insignia-device")).toBeNull();
    expect(lettered.querySelector(".house-emblem-letter")?.textContent).toBe("H");
    expect(emblemFaceHtml("<", undefined, "#3a7bd5")).toContain("&lt;");
  });

  it("takes the initial from the House name", () => {
    expect(emblemInitial("  harrow")).toBe("H");
    expect(emblemInitial("")).toBe("?");
  });

  it("names each crest", () => {
    // Aether-age names (2026-12-22); the ids never change.
    expect(crestLabel("crest-gear-wing")).toBe("Thrust wing");
    expect(crestLabel("crest-kraken")).toBe("Void kraken");
    expect(crestLabel("crest-stag")).toBe("Stag");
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
    expect(host.querySelector(`.crest-pick-emblem.house-emblem path[d="${INSIGNIA_FRAME}"]`)?.getAttribute("fill")).toBe("#123456");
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

  it("lets an account pick a waystation crest it found or bought, marked as a find", () => {
    const available = availableCrests({ ownedCosmetics: ["crest-starship"] });
    expect(available).toContain("crest-starship");
    const host = document.createElement("div");
    host.innerHTML = crestPickerHtml({ color: "#123456", initial: "H", selected: "crest-starship", available, disabled: false, attr: "data-profile-edit-crest" });
    const pick = host.querySelector('[data-profile-edit-crest="crest-starship"]');
    expect(pick?.getAttribute("aria-pressed")).toBe("true");
    expect(pick?.querySelector("svg.house-insignia.is-found")).not.toBeNull();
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
