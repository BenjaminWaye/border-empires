// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import type { TechInfo } from "../client-types.js";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { manifestDetailHtml } from "./client-hud-v2-manifest.js";
import { manifestClick } from "./client-hud-v2-manifest-click.js";
import { screenClick } from "./client-hud-v2-screens.js";

const fortTech: TechInfo = {
  id: "fortification",
  name: "Fortification",
  tier: 1,
  branch: "war",
  prereqIds: [],
  description: "",
  mods: {},
  effects: { unlockForts: true },
  requirements: { gold: 40, resources: {} }
};

describe("manifest building chips", () => {
  afterEach(() => {
    screen.id = null;
    document.body.innerHTML = "";
  });

  // Six-player playtest 2027-01-01: "Hive Mind Module I", 70 coin, and not a word on what it does.
  it("says what a Manifest that only adds a flag gives", () => {
    const hive: TechInfo = { ...fortTech, id: "muster-discipline", name: "Hive Mind Module I", effects: { musterMaxTilesAdd: 1 } };
    const html = manifestDetailHtml({ techs: [hive], owned: new Set(), selectedId: hive.id, closedLanes: new Set(), gold: 100, choices: new Set([hive.id]), afcTier: 0 });
    expect(html).toContain("+1 flag: one more army in the field at the same time");
  });

  // Six-player playtests (pt-techtree): the card covered half the phone's tree and could not be closed.
  it("closes, and opens again on the next item tapped", () => {
    const draw = () => manifestDetailHtml({ techs: [fortTech], owned: new Set(), selectedId: screen.manifestSelectedId, closedLanes: new Set(), gold: 100, choices: new Set(["fortification"]), afcTier: 0 });
    screen.id = "manifest";
    screen.manifestSelectedId = "";
    document.body.innerHTML = `<div id="hud-v2-screen">${draw()}<button data-v2-manifest-select="fortification"></button></div>`;
    const deps = { state: createInitialState(), renderHud: () => undefined } as unknown as HudV2Deps;
    const tap = (selector: string) => manifestClick(deps, document.querySelector(selector)!, () => undefined, () => undefined);
    expect(tap("[data-v2-manifest-close]")).toBe(true);
    expect(draw()).toBe("");
    expect(tap("[data-v2-manifest-select]")).toBe(true);
    expect(draw()).toContain("Fortification");
    screen.manifestSelectedId = "";
  });

  // Regression: pressing a building in the tech tree did nothing.
  it("opens the building's info card", () => {
    const html = manifestDetailHtml({ techs: [fortTech], owned: new Set(), selectedId: "fortification", closedLanes: new Set(), gold: 100, choices: new Set(["fortification"]), afcTier: 0 });
    expect(html).toContain('data-v2-info-structure="FORT"');
    document.body.innerHTML = `<div id="hud-v2-screen">${html}</div>`;
    let rendered = 0;
    const state = createInitialState();
    const deps = { state, renderHud: () => { rendered += 1; } } as unknown as HudV2Deps;
    screen.id = "manifest";
    const chip = document.querySelector('[data-v2-info-structure="FORT"]');
    expect(chip).not.toBeNull();
    expect(screenClick(deps, chip as Element)).toBe(true);
    expect(state.structureInfoKey).toBe("FORT");
    expect(state.crystalAbilityInfoKey).toBe("");
    expect(rendered).toBe(1);
  });
});
