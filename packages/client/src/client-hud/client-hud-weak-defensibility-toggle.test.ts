// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { bindWeakDefensibilityToggle, toggleWeakDefensibility } from "./client-hud-weak-defensibility-toggle.js";
import type { ClientState } from "../client-state/client-state.js";
import { takeHudV2MapReveal } from "../client-hud-v2/client-hud-v2-map-reveal.js";
import { integrityDropCardHtml } from "../client-integrity-drop/client-integrity-drop-card.js";
import type { IntegrityDropNotice } from "../client-integrity-drop/client-integrity-drop-cause.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const setup = () => {
  const tiles = new Map<string, Tile>();
  // Compact 2x2 block (each tile 2 open sides) plus a lone tile with 4.
  const coords: Array<[number, number]> = [[10, 10], [11, 10], [10, 11], [11, 11], [40, 40]];
  for (const [x, y] of coords) tiles.set(keyFor(x, y), { x, y, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  const state = { tiles, me: "me", showWeakDefensibility: false, camX: 0, camY: 0, camSubX: 3, camSubY: 4, selected: undefined as { x: number; y: number } | undefined };
  const pushFeed = vi.fn();
  const deps = {
    keyFor,
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    terrainAt: (x: number, y: number) => tiles.get(keyFor(x, y))?.terrain ?? "LAND",
    pushFeed,
    requestViewRefresh: vi.fn(),
    rerender: vi.fn(),
    actionFlow: { openSingleTileActionMenu: vi.fn() }
  };
  return { state, deps, pushFeed };
};

// Regression (playtest): "Show weak tiles" only toggled the highlight -- the
// camera stayed put and nothing said why a tile was weak.
describe("toggleWeakDefensibility", () => {
  it("pans the camera to the weakest tile and says why it is weak", () => {
    const { state, deps, pushFeed } = setup();
    toggleWeakDefensibility(state, deps);
    expect(state.showWeakDefensibility).toBe(true);
    expect({ camX: state.camX, camY: state.camY, camSubX: state.camSubX, camSubY: state.camSubY }).toEqual({ camX: 40, camY: 40, camSubX: 0, camSubY: 0 });
    expect(state.selected).toEqual({ x: 40, y: 40 });
    expect(String(pushFeed.mock.calls[0]?.[0])).toContain("Weakest at (40, 40): 4 open sides");
  });

  it("leaves the camera alone when hiding the highlight", () => {
    const { state, deps } = setup();
    state.showWeakDefensibility = true;
    toggleWeakDefensibility(state, deps);
    expect(state.showWeakDefensibility).toBe(false);
    expect([state.camX, state.camY]).toEqual([0, 0]);
  });
});

// First-15 playtest 2026-11-28 (pt-worldbuilder): on a phone, "Show (589, 30)" moved the camera behind the
// Empire Integrity sheet, which covers the whole map, so nothing seemed to happen.
describe("Integrity Show buttons", () => {
  afterEach(() => {
    document.body.className = "";
    document.body.innerHTML = "";
  });

  const press = (compact: boolean) => {
    const { state, deps } = setup();
    document.body.classList.toggle("hud-v2-compact", compact);
    document.body.innerHTML = `<button data-weak-def-focus="589,30">Show (589, 30)</button>`;
    const closePanel = vi.fn();
    bindWeakDefensibilityToggle(document.body, state as unknown as ClientState, { ...deps, closePanel });
    document.querySelector<HTMLButtonElement>("[data-weak-def-focus]")!.click();
    return { state, closePanel };
  };

  it("closes the panel on a phone so the camera move shows", () => {
    const { state, closePanel } = press(true);
    expect([state.camX, state.camY]).toEqual([589, 30]);
    expect(closePanel).toHaveBeenCalledOnce();
  });

  it("keeps the desktop side panel open beside the map", () => {
    const { state, closePanel } = press(false);
    expect([state.camX, state.camY]).toEqual([589, 30]);
    expect(closePanel).not.toHaveBeenCalled();
  });

  // First-15 playtest round 3 (pt-warlord): Show closed Integrity but left the Diplomacy screen over the map.
  it("asks the HUD to close a full-screen view over the map", () => {
    takeHudV2MapReveal();
    press(true);
    expect(takeHudV2MapReveal()).toBe(true);
  });
});

// Owner-approved 2026-12-01: the drop card's "Show (x, y)" for a hole only centred the map, so players tapped
// around for the action. A hole's button reads "Take" and opens the tile's menu, where Expand is.
describe("Integrity Take button (hole)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const pressCard = (notice: IntegrityDropNotice) => {
    const { state, deps } = setup();
    state.tiles.set("7,3", { x: 7, y: 3, terrain: "LAND" });
    document.body.innerHTML = integrityDropCardHtml(notice);
    bindWeakDefensibilityToggle(document.body, state as unknown as ClientState, deps);
    const btn = document.querySelector<HTMLButtonElement>("[data-weak-def-focus]")!;
    const label = btn.textContent;
    btn.click();
    return { state, label, open: deps.actionFlow.openSingleTileActionMenu };
  };
  const base = { fromPct: 80, toPct: 70, focus: { x: 7, y: 3 }, at: 0 } as const;

  it("labels a hole Take and opens its tile menu", () => {
    const { state, label, open } = pressCard({ ...base, kind: "hole", cause: "Hole at (7, 3)", fix: "Take the hole" });
    expect(label).toBe("Take (7, 3)");
    expect(state.selected).toEqual({ x: 7, y: 3 });
    expect(open).toHaveBeenCalledWith(state.tiles.get("7,3"), expect.any(Number), expect.any(Number));
  });

  it("keeps Show for other causes: centres and selects, no menu", () => {
    const { state, label, open } = pressCard({ ...base, kind: "thin_line", cause: "Thin line in the north", fix: "Fill in behind it" });
    expect(label).toBe("Show (7, 3)");
    expect([state.camX, state.camY, state.selected]).toEqual([7, 3, { x: 7, y: 3 }]);
    expect(open).not.toHaveBeenCalled();
  });
});
