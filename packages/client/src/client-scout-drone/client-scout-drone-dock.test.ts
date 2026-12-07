// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { enqueueFullscreenCard, resetFullscreenCardQueueForTests } from "../client-fullscreen-card-queue/client-fullscreen-card-queue.js";
import { screen as hudV2Screen } from "../client-hud-v2/client-hud-v2-context.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { renderScoutDroneDock, scoutDockChargesLeft } from "./client-scout-drone-dock.js";

const planningState = () => {
  const state = createInitialState();
  state.me = "me";
  state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me", afc: { ownerId: "me", status: "active" } } as Tile);
  state.scoutDronePicking = { active: true, stops: [{ x: 1, y: 6 }], bumpAt: 0, shakeAt: 0, launches: 0 };
  return state;
};

describe("scout drone dock", () => {
  // Review 2026-11-21: the dock rebuilt its buttons every second, so a press spanning a refresh was lost.
  it("keeps the same buttons across refreshes, so a press never lands on a replaced element", () => {
    const state = planningState();
    const deps = { send: vi.fn(() => true), rerender: vi.fn(), now: () => 0 };
    renderScoutDroneDock(state, deps);
    const go = document.querySelector("#scout-drone-dock .sd-go");
    const cancel = document.querySelector("#scout-drone-dock .sd-cancel");
    renderScoutDroneDock(state, { ...deps, now: () => 1_000 });
    expect(document.querySelector("#scout-drone-dock .sd-go")).toBe(go);
    expect(document.querySelector("#scout-drone-dock .sd-cancel")).toBe(cancel);
    (go as HTMLButtonElement).click();
    expect(deps.send).toHaveBeenCalledWith(expect.objectContaining({ type: "EXPLORE", waypoints: [{ x: 1, y: 6 }] }));
    renderScoutDroneDock(state, deps);
    expect((document.getElementById("scout-drone-dock") as HTMLElement).style.display).toBe("none");
  });

  // Playtest Run 5: own land touching a rival's, fog past it. The plan's only stop was pulled back onto
  // the player's own land, Go sent it and the server said "Explore past your own land".
  // Rival land is open ground for the drone (owner 2026-12-05): it no longer blocks a plan.
  it("lets a plan fly over a seen rival's land right past home", () => {
    const state = planningState();
    state.tiles.set("1,2", { x: 1, y: 2, terrain: "LAND", ownerId: "me" } as Tile);
    state.tiles.set("1,3", { x: 1, y: 3, terrain: "LAND", ownerId: "rival" } as Tile);
    const deps = { send: vi.fn(() => true), rerender: vi.fn(), now: () => 0 };
    renderScoutDroneDock(state, deps);
    const go = document.querySelector("#scout-drone-dock .sd-go") as HTMLButtonElement;
    expect(go.disabled).toBe(false);
    expect(go.textContent).not.toBe("Blocked");
    go.click();
    expect(deps.send).toHaveBeenCalledTimes(1);
  });

  // Owner 2026-11-21: eight charge pips overflowed a 375px phone; one counter replaces them.
  it("shows one count of charges still free to place", () => {
    const state = planningState();
    state.scoutDroneCharges = { max: 8, refillMs: 14_400_000, usedAt: [0, 0] };
    const deps = { send: vi.fn(() => true), rerender: vi.fn(), now: () => 1_000 };
    renderScoutDroneDock(state, deps);
    expect(scoutDockChargesLeft(state, 1_000)).toBe(5);
    expect(document.querySelector("#scout-drone-dock .sd-count b")?.textContent).toBe("5");
    expect(document.querySelector("#scout-drone-dock .sd-count small")?.textContent).toBe("/8");
    expect(document.querySelectorAll("#scout-drone-dock .sd-pip")).toHaveLength(0);
  });

  // Review of PR #2931: the dock sat over the Town captured card's buttons, as the flight pill did.
  it("steps aside while a full-screen card is up, keeping the plan, and comes back when it closes", () => {
    const state = planningState();
    const deps = { send: vi.fn(() => true), rerender: vi.fn(), now: () => 0 };
    const overlay = document.body.appendChild(document.createElement("div"));
    let close = (): void => undefined;
    enqueueFullscreenCard({ key: "town-capture", show: (done) => ((close = done), overlay) });
    try {
      renderScoutDroneDock(state, deps);
      expect((document.getElementById("scout-drone-dock") as HTMLElement).style.display).toBe("none");
      expect(state.scoutDronePicking.stops).toHaveLength(1);
      close();
      renderScoutDroneDock(state, deps);
      expect((document.getElementById("scout-drone-dock") as HTMLElement).style.display).toBe("flex");
    } finally {
      overlay.remove();
      resetFullscreenCardQueueForTests();
    }
  });

  // Owner 2026-12-07: the dock sat over the Settings panel's Log Out button on a phone. Panels, menu screens and
  // sheets sit inside #hud's stacking context, so the dock steps aside for them, by the pill's rule. It reads state,
  // not the DOM: the HUD draws the dock before it shows or hides #side-panel.
  it("steps aside while a panel, menu screen or sheet is open, keeping the plan", () => {
    const state = planningState();
    const deps = { send: vi.fn(() => true), rerender: vi.fn(), now: () => 0 };
    const dock = (): HTMLElement => document.getElementById("scout-drone-dock") as HTMLElement;
    try {
      state.activePanel = "settings";
      renderScoutDroneDock(state, deps);
      expect(dock().style.display).toBe("none");
      expect(state.scoutDronePicking.stops).toHaveLength(1);
      state.activePanel = null;
      renderScoutDroneDock(state, deps);
      expect(dock().style.display).toBe("flex");
      hudV2Screen.id = "diplomacy";
      renderScoutDroneDock(state, deps);
      expect(dock().style.display).toBe("none");
      hudV2Screen.id = null;
      renderScoutDroneDock(state, deps);
      expect(dock().style.display).toBe("flex");
    } finally {
      hudV2Screen.id = null;
    }
  });
});
