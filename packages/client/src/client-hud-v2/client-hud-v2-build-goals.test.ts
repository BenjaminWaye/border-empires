// @vitest-environment happy-dom
// Owner report 2026-12-27 (phone): a town with 0 of 3 biota showed nothing saying it was Unruly, since the notice sat below the
// upgrade; its build list was paragraphs, with nothing saying what fixes Unruly, food, coin or war.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { createInitialState } from "../client-state/client-state.js";
import { buildEffectsHtml } from "./client-hud-v2-build-effects.js";
import { buildGoalPicks } from "./client-hud-v2-build-goals.js";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { screenClick } from "./client-hud-v2-screens.js";
import { townScreenRegions, type TownScreenInput } from "./client-hud-v2-town.js";
import { upgradeBiotaNote } from "./client-hud-v2-town-biota-fix.js";

const css = (name: string): string => readFileSync(new URL(name, import.meta.url), "utf8");
const act = (id: TileActionDef["id"], label: string, extra: Partial<TileActionDef> = {}): TileActionDef => ({ id, label, detail: `Long text about ${label}`, ...extra });
const vivarium = act("build_vivarium", "Build Vivarium", { disabled: true, disabledReason: "Requires Census Office", techLinkId: "census-records" });
const farm = act("build_farm_plot", "Build Farm Plot");
const manufactory = act("build_manufactory", "Build Manufactory");
const umbriteFactory = act("build_umbrite_weapons_factory", "Build Umbrite Weapons Factory", { disabled: true, disabledReason: "Need 1 free UMBRITE slot" });
const titaniumFactory = act("build_titanium_weapons_factory", "Build Titanium Weapons Factory");
const grow = act("grow_great_city_to_monumental_city", "Upgrade Great City to Monumental City", { cost: "160 coin + 1 FOOD slot" });

const town = {
  x: 0, y: 300, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: { name: "Arcelharbor", type: "MARKET", goldPerMinute: 5, isFed: true, population: 9_998_575, maxPopulation: 10_000_000, populationTier: "GREAT_CITY", connectedTownCount: 0, connectedTownBonus: 0 }
} as unknown as Tile;
const view = { title: "Arcelharbor", actions: [grow], buildings: [farm, manufactory, umbriteFactory, titaniumFactory], lockedBuildings: [vivarium] } as unknown as TileMenuView;
const unruly = { tileKey: "0,300", received: 0, needed: 3, manpowerTier: "TOWN" as const };
const regions = (extra: Partial<TownScreenInput> = {}) =>
  townScreenRegions({ town, focus: town, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined, ...extra });
const goals = (html: string): string[] => [...html.matchAll(/class="v2t-goal-k">([^<]+)</g)].map((m) => m[1]!);

describe("town screen: Unruly is seen first", () => {
  it("tags the town's tier and puts the notice between its name and its growth", () => {
    const { left } = regions({ biota: unruly });
    expect(left).toMatch(/class="v2t-sub">Great City · <span class="v2t-unruly-tag"[^>]*>❋ Unruly 0\/3</);
    expect(left.indexOf("v2t-biota-alert")).toBeLessThan(left.indexOf('class="v2t-growth"'));
    expect(regions().left).not.toContain("Unruly");
  });

  it("keeps the notice with the name on phones, ahead of the growth bar and the upgrade", () => {
    expect(css("./client-hud-v2-town-focus.css")).toMatch(/hud-v2-compact \.v2t-name-row, body\.hud-v2-compact \.v2t-biota-alert \{ order: -3; \}/);
  });

  it("names only the new tier on the upgrade button, which may shrink and wrap on phones", () => {
    expect(regions().left).toContain(">Upgrade to Monumental City</button>");
    expect(css("./client-hud-v2-compact-screens.css")).toMatch(/hud-v2-compact \.v2t-grow \{ flex: 0 1 auto; min-width: 0; height: auto;/);
  });

  it("says in a few words what an upgrade into Unruly does", () => {
    expect(upgradeBiotaNote("GREAT_CITY", "METROPOLIS", { received: 0, needed: 3 }, { kind: "town", received: 0, needed: 6 })).toBe("Stays Unruly · 0 of 6 biota · no extra manpower or Coin");
    expect(upgradeBiotaNote("GREAT_CITY", "METROPOLIS", { received: 3, needed: 3 }, { kind: "town", received: 3, needed: 6 })).toBe("Turns Unruly · 3 of 6 biota · less Coin than now, only part of the extra manpower");
  });
});

describe("town screen: what to build for each goal", () => {
  afterEach(() => {
    screen.id = null;
    screen.townBuildSelection = undefined;
    screen.townCategory = undefined;
    document.body.innerHTML = "";
  });

  it("leads with the Unruly fix, even while it needs research, then a building per goal", () => {
    const { build } = regions({ biota: unruly });
    expect(goals(build)).toEqual(["Fix Unruly · Locked", "Food", "Coin", "War"]);
    expect(build).toMatch(/v2t-goal-urgent v2t-goal-off" data-v2-town-build="build_vivarium"[\s\S]*?>Fix Unruly · Locked<[\s\S]*?\+1 biota · need 3</);
    expect(goals(regions().build)).toEqual(["Food", "Coin", "War"]);
    expect(goals(regions({ upgradeBiota: { target: "METROPOLIS", shortfall: { kind: "town", received: 3, needed: 6 } } }).build)[0]).toBe("Avoid Unruly · Locked");
  });

  it("marks Food as needed when the town is unfed or no FOOD slot is free, not while its garrison is on its way", () => {
    const urgentFood = (extra: Partial<TownScreenInput>): boolean => /v2t-goal-urgent" data-v2-town-build="build_farm_plot"/.test(regions(extra).build);
    const unfed = { ...town, town: { ...town.town!, isFed: false } } as Tile;
    expect(urgentFood({})).toBe(false);
    expect(urgentFood({ foodSlotsFull: true })).toBe(true);
    expect(urgentFood({ town: unfed })).toBe(true);
    expect(urgentFood({ town: unfed, garrison: "on_its_way" })).toBe(false);
  });

  it("picks the building that can go up now over a blocked one", () => {
    expect(buildGoalPicks([umbriteFactory, titaniumFactory], {}).map((p) => p.building.id)).toEqual(["build_titanium_weapons_factory"]);
    expect(buildGoalPicks([umbriteFactory], {}).map((p) => p.building.id)).toEqual(["build_umbrite_weapons_factory"]);
  });

  it("opens the building's tab with it picked", () => {
    document.body.innerHTML = `<div id="hud-v2-screen">${regions({ biota: unruly }).build}</div>`;
    screen.id = "town";
    const deps = { state: createInitialState(), renderHud: () => undefined } as unknown as HudV2Deps;
    expect(screenClick(deps, document.querySelector('.v2t-goal[data-v2-town-build="build_manufactory"]') as Element)).toBe(true);
    expect(screen.townBuildSelection).toBe("build_manufactory");
    expect(screen.townCategory).toBe("town_support");
  });
});

describe("build list: what each building gives", () => {
  it("shows chips instead of the paragraph until the row is picked", () => {
    const { build } = regions({ category: "town_support" });
    expect(build).toContain("+8 coin/day");
    expect(build).toContain("+10% town coin");
    expect(build).not.toContain("Long text about");
    const picked = regions({ category: "town_support", buildSelection: "build_manufactory" }).build;
    expect(picked).toContain("Long text about Build Manufactory");
    expect(picked).not.toContain("Long text about Build Farm Plot");
  });

  it("keeps the text of a building with no chips, and says when a build garrisons its tile first", () => {
    expect(buildEffectsHtml({ id: "build_astral_dock_part_1", detail: "x" })).toBe("");
    expect(buildEffectsHtml({ id: "build_relay_beacon", detail: "Beacon • garrisons this tile first" })).toContain("Garrisons this tile first");
  });

  it("leaves out the Manufactory's percent where the Clearing House is unknown", () => {
    expect(buildEffectsHtml(manufactory)).not.toContain("town coin");
    expect(buildEffectsHtml(manufactory, { clearingHouse: true })).not.toBe(buildEffectsHtml(manufactory, { clearingHouse: false }));
  });
});
