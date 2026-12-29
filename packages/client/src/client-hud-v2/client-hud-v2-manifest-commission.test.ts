// @vitest-environment happy-dom
// The Manifest screen around a commission in flight, through the real screen and click handler.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { clearTechCommissionOnError, markTechCommissionPending } from "../client-tech-commission/client-tech-commission.js";
import type { TechInfo } from "../client-types.js";
import { screen, SCREEN_HOST_ID, SCREEN_OPENED_GRACE_MS, type HudV2Deps } from "./client-hud-v2-context.js";
import { manifestClick } from "./client-hud-v2-manifest-click.js";
import { closeScreen, openScreen, renderScreen } from "./client-hud-v2-screens.js";

const tech = (id: string, name: string, prereqIds: string[] = []): TechInfo => ({
  id, name, tier: prereqIds.length + 1, branch: "economy", prereqIds, description: "", mods: {},
  requirements: { gold: 40, resources: {}, canResearch: prereqIds.length === 0 }
});

let clock = 10_000;

const setup = () => {
  document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
  const state = createInitialState();
  state.me = "p1";
  state.gold = 1_000;
  state.techCatalog = [tech("a", "Alpha Works"), tech("b", "Beta Works"), tech("c", "Gamma Works", ["a"])];
  state.techChoices = ["a", "b"];
  const deps = {
    state,
    ownerColor: () => "#888",
    sendGameMessage: () => true,
    renderHud: () => undefined,
    requestViewRefresh: () => undefined,
    wrapX: (x: number) => x,
    wrapY: (y: number) => y,
    actionFlow: { hideTileActionMenu: () => undefined, chooseTech: (id: string) => markTechCommissionPending(state, id, Date.now()) }
  } as unknown as HudV2Deps;
  const show = (): string => {
    // Then a tick, as in the live HUD: it moves the redraw key on, so the next open (or test) draws again.
    openScreen(deps, "manifest");
    clock += SCREEN_OPENED_GRACE_MS;
    renderScreen(deps);
    return document.getElementById("v2m-detail")!.innerHTML;
  };
  return { state, deps, show };
};

describe("commissioning on the Manifest screen", () => {
  beforeEach(() => {
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    screen.manifestSelectedId = "";
  });
  afterEach(() => {
    vi.restoreAllMocks();
    closeScreen(setup().deps, { toMap: true });
    screen.manifestSelectedId = "";
    document.body.innerHTML = "";
  });

  // Regression (fast playtest run 4, pt-techtree): a double tap on the Manifest tab bought a Manifest.
  it("ignores the second tap of the double tap that opened the screen", () => {
    const { deps, state, show } = setup();
    show();
    clock -= SCREEN_OPENED_GRACE_MS - 200;
    const tap = () => manifestClick(deps, document.querySelector("[data-v2-manifest-commission]")!, () => undefined, () => undefined);
    tap();
    expect(state.pendingTechUnlockId).toBeFalsy();
    clock += SCREEN_OPENED_GRACE_MS;
    tap();
    expect(state.pendingTechUnlockId).toBe("a");
  });

  it("keeps the card on the commissioned Manifest when nothing was picked first", () => {
    const { deps, show } = setup();
    expect(show()).toContain("Alpha Works");
    manifestClick(deps, document.querySelector("[data-v2-manifest-commission]")!, () => undefined, () => undefined);
    const card = show();
    expect(card).toContain("Alpha Works");
    expect(card).toContain(">Commissioned</button>");
  });

  it("stops claiming it is commissioned once an error may be about it", () => {
    const { state, show } = setup();
    screen.manifestSelectedId = "a";
    markTechCommissionPending(state, "a", Date.now());
    expect(show()).toContain(">Commissioned</button>");
    clearTechCommissionOnError(state, "SIMULATION_UNAVAILABLE");
    expect(show()).toContain("Commissioning…");
    expect(document.getElementById("v2s-head-right")!.textContent).toContain("0 / 3");
  });

  it("does not call a follow-on Manifest locked when only the confirmation is missing", () => {
    const { state, show } = setup();
    screen.manifestSelectedId = "c";
    expect(show()).toContain(">Locked</button>");
    markTechCommissionPending(state, "a", Date.now());
    expect(show()).toContain("Confirming last order…");
  });

  // Regression (fast playtest run 10, pt-techtree): the tree reopened at its top left, away from the item on the card.
  it("reopens with the tree at the item its card shows, and leaves the tree alone on later redraws", () => {
    const { deps, state, show } = setup();
    const revealed: string[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) { revealed.push((this as HTMLElement).dataset.v2ManifestSelect ?? ""); });
    screen.manifestSelectedId = "c";
    show();
    expect(revealed).toEqual(["c"]);
    state.gold += 5;
    renderScreen(deps);
    expect(revealed).toEqual(["c"]);
    closeScreen(deps, { toMap: true });
    show();
    expect(revealed).toEqual(["c", "c"]);
    // Nothing picked yet, as after a reload: the card shows a default, and the tree goes to that one.
    screen.manifestSelectedId = "";
    closeScreen(deps, { toMap: true });
    show();
    expect(revealed.at(-1)).toBe("a");
    expect(revealed).toHaveLength(3);
  });
});
