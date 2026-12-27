// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { CREST_COSMETIC_IDS, type CrestCosmeticId } from "@border-empires/shared";
import { crestTier } from "../client-house-crest/client-house-crest-art.js";
import { INSIGNIA_FRAME, INSIGNIA_KEYLINE } from "../client-house-crest/client-house-crest-insignia.js";
import { navHtml } from "./client-hud-v2-nav.js";

const FOUND_CREST = CREST_COSMETIC_IDS.find((id) => crestTier(id) === "found")!;
const PRISM_CREST = CREST_COSMETIC_IDS.find((id) => crestTier(id) === "prism")!;

it("keeps destination names inside buttons and exposes the selected destination", () => {
  const host = document.createElement("div");
  host.innerHTML = navHtml({ name: "House", color: "#abc", afcReady: 2, diplomacyRequests: 1, chronicleUnread: 65, active: "towns" });
  const buttons = Array.from(host.querySelectorAll(".hud-v2-bubble"));
  expect(buttons.map((b) => b.querySelector(".hud-v2-bubble-label")?.textContent)).toEqual(["Manifest", "Towns", "AFC", "Diplomacy", "Ranks", "Chronicle"]);
  expect(host.querySelector('[aria-pressed="true"]')?.getAttribute("data-hud-v2-open")).toBe("towns");
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
  expect(host.querySelector('[data-hud-v2-open="chronicle"] .hud-v2-bubble-badge-info')?.textContent).toBe("65");
  expect(host.querySelector('[data-hud-v2-open="diplomacy"] .hud-v2-bubble-badge-info')).toBeNull();
});

it("shows a gained rank on the Ranks bubble, and nothing there otherwise", () => {
  const host = document.createElement("div");
  const input = { name: "House", color: "#abc", afcReady: 0, diplomacyRequests: 0, chronicleUnread: 0, active: undefined };
  host.innerHTML = navHtml({ ...input, rankChange: "#36 → #33" });
  expect(host.querySelector('[data-hud-v2-open="ranks"] .hud-v2-bubble-badge')?.textContent).toBe("#36 → #33");
  host.innerHTML = navHtml(input);
  expect(host.querySelector(".hud-v2-bubble-badge")).toBeNull();
});

it("lifts a gained rank above the phone bar, where it would cover the Diplomacy count and run under Chronicle", () => {
  const css = readFileSync("src/client-hud-v2/client-hud-v2-compact.css", "utf8");
  const top = Number(/\.hud-v2-bubble-badge-note \{ top: (-?\d+)px/.exec(css)?.[1]);
  expect(top).toBeLessThanOrEqual(-15 - 4); // its own height, and the bar's padding
});

it("keeps the icon-only Profile button named and selected for assistive technology", () => {
  const host = document.createElement("div");
  host.innerHTML = navHtml({ name: "House", color: "#abc", afcReady: 0, diplomacyRequests: 0, chronicleUnread: 0, active: "self" });
  const crest = host.querySelector('[data-hud-v2-open="self"]');
  expect(crest?.textContent).toBe("H");
  expect(crest?.getAttribute("aria-label")).toBe("House, your profile");
  expect(host.querySelector('[aria-pressed="true"]')?.getAttribute("data-hud-v2-open")).toBe("self");
  expect(host.querySelectorAll('[aria-pressed="true"]')).toHaveLength(1);
});

it("fills the crest button with the House colour, edge to edge", () => {
  const host = document.createElement("div");
  host.innerHTML = navHtml({ name: "House", color: "#2a4bd0", crest: "crest-nova", afcReady: 0, diplomacyRequests: 0, chronicleUnread: 0, active: "towns" });
  const crest = host.querySelector<HTMLElement>('[data-hud-v2-open="self"]');
  expect(crest?.getAttribute("style")).toContain("background-color:#2a4bd0");
  expect(crest?.querySelector(".hud-v2-crest-emblem .house-insignia")).not.toBeNull();
});

it.each<CrestCosmeticId | undefined>([undefined, "crest-cog", FOUND_CREST])("draws no stray octagon inside the House button (crest: %s)", (crest) => {
  const css = readFileSync(`${process.cwd()}/src/client-hud-v2/client-hud-v2.css`, "utf8");
  const hidden = /^(\.hud-v2-crest-emblem [^{\n]*house-insignia-keyline) \{ display: none; \}$/m.exec(css)?.[1];
  expect(hidden).toBeDefined();
  const host = document.createElement("div");
  host.innerHTML = navHtml({ name: "Wren", color: "#2a4bd0", ...(crest ? { crest } : {}), afcReady: 0, diplomacyRequests: 0, chronicleUnread: 0, active: "towns" });
  const keylines = host.querySelectorAll(`path[d="${INSIGNIA_KEYLINE}"]`);
  expect(keylines).toHaveLength(1);
  expect(Array.from(host.querySelectorAll(hidden ?? "none"))).toEqual(Array.from(keylines));
});

it("keeps a Prism crest's coloured field and foil edge on the House button", () => {
  const host = document.createElement("div");
  host.innerHTML = navHtml({ name: "Wren", color: "#2a4bd0", crest: PRISM_CREST, afcReady: 0, diplomacyRequests: 0, chronicleUnread: 0, active: "towns" });
  expect(host.querySelector(".house-insignia-keyline")).toBeNull();
  expect(host.querySelector(`path[d="${INSIGNIA_KEYLINE}"]`)?.getAttribute("fill")).toBe("#2a4bd0");
  expect(host.querySelector(`path[d="${INSIGNIA_FRAME}"][stroke^="url(#"]`)).not.toBeNull();
});
