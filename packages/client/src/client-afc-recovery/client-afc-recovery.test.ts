import { applyDomainUpdateMessage } from "../client-domain-update-handler/client-domain-update-handler.js";
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { applyAfcStateMessage } from "../client-afc-upgrades/client-afc-state.js";
import { gateAfcConstructionActions, gateTileConstructionActions } from "./client-afc-recovery-actions.js";
import { renderAfcRecovery } from "./client-afc-recovery.js";

const fixture = (gold = 500) => {
  const state = createInitialState();
  state.me = "me"; state.authSessionReady = true; state.needsSeasonJoin = false; state.gold = gold;
  state.tiles.set("10,10", { x: 10, y: 10, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
  const send = vi.fn().mockReturnValue(true);
  const placementOverlayEl = document.createElement("div");
  const placementLabelEl = document.createElement("div");
  const render = () => renderAfcRecovery({ state, send, rerender: render, placementOverlayEl, placementLabelEl });
  const update = (recovery: object) => { applyAfcStateMessage(state, { afcRecovery: recovery }); render(); };
  return { state, send, update, render, placementOverlayEl };
};
afterEach(() => { document.body.innerHTML = ""; document.body.className = ""; vi.restoreAllMocks(); vi.useRealTimers(); });

describe("AFC recovery popup", () => {
  // A House that lost its last tile (not just its last AFC) waits for Redeploy instead: one screen, not two.
  it("stays hidden while the server says the House holds no land, and returns once it does", () => {
    const f = fixture();
    applyAfcStateMessage(f.state, { type: "PLAYER_UPDATE", landless: true, afcRecovery: { globalLosses: 1, requiredSince: 1000 } });
    f.render();
    expect(f.state.houseLandless).toBe(true);
    expect(document.getElementById("afc-recovery-ui")).toBeNull();
    applyAfcStateMessage(f.state, { type: "PLAYER_UPDATE", landless: false, afcRecovery: { globalLosses: 1, requiredSince: 1000 } });
    f.render();
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Your last AFC has been lost");
  });

  it("opens on AFC loss with the flat 20 coin quote, however many AFCs the planet has lost, and arms a landing site", () => {
    const f = fixture(); f.update({ globalLosses: 15, requiredSince: 1000 });
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("Call down a new AFC to continue construction");
    expect(document.body.textContent).toContain("20 coin");
    expect(document.body.textContent).not.toContain("160 coin");
    document.querySelector<HTMLButtonElement>("[data-afc-choose]")!.click();
    expect(f.state.buildingPlacement).toMatchObject({ active: true, structureType: "AFC", x: 10, y: 10 });
    expect(f.placementOverlayEl.style.display).toBe("flex");
    expect(f.state.afcRecoveryPopupOpen).toBe(false);
  });

  // Playtest 2026-12: the card named neither who took the AFC nor where.
  it("says who captured the AFC and where, and shows the place on the map", () => {
    const f = fixture();
    f.state.playerNames.set("rival", "House <b>Kara</b>");
    f.update({ globalLosses: 1, requiredSince: 1000, lostAt: { x: 41, y: 7, captorId: "rival" } });
    expect(document.querySelector("[data-afc-loss]")?.textContent).toBe("Captured by House <b>Kara</b> · (41, 7)");
    document.querySelector<HTMLButtonElement>("[data-afc-show]")!.click();
    expect(f.state).toMatchObject({ camX: 41, camY: 7, afcRecoveryPopupOpen: false });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.querySelector(".afc-recovery-status-minimized")).not.toBeNull();
  });

  it("never shows a captor's raw id, names no captor for a destroyed AFC, and copes with a loss saved without a place", () => {
    const f = fixture();
    f.update({ globalLosses: 1, requiredSince: 1000, lostAt: { x: 41, y: 7, captorId: "uid-123" } });
    expect(document.querySelector("[data-afc-loss]")?.textContent).toBe("Captured · (41, 7)");
    f.update({ globalLosses: 1, requiredSince: 1000, lostAt: { x: 41, y: 7 } });
    expect(document.querySelector("[data-afc-loss]")?.textContent).toBe("Destroyed · (41, 7)");
    f.update({ globalLosses: 1, requiredSince: 1000 });
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(document.querySelector("[data-afc-show]")).toBeNull();
  });

  it("disables an unaffordable delivery, allows continued fighting, and reopens on cancellation", () => {
    const f = fixture(10); f.update({ globalLosses: 5, requiredSince: 1000 });
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(true);
    document.querySelector<HTMLButtonElement>("[data-afc-fight]")!.click();
    f.update({ globalLosses: 6, requiredSince: 1000 });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.querySelector(".afc-recovery-status")?.getAttribute("aria-label")).toContain("Construction suspended");
    f.update({ globalLosses: 6, requiredSince: 2000, cancellation: "Landing site lost" });
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(document.body.textContent).toContain("Landing site lost");
  });

  // Fast playtest run 7, pt-predator: the gold button was a dead end, twice.
  it("says there is nowhere to land before the button is pressed, and frees it once there is", () => {
    const f = fixture();
    const known = new Map(f.state.tiles);
    f.state.tiles.clear();
    f.state.tilesRevision += 1;
    f.update({ globalLosses: 1, requiredSince: 1000 });
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(true);
    expect(document.querySelector("[data-afc-no-site]")?.textContent).toContain("No clear landing site");
    for (const [key, tile] of known) f.state.tiles.set(key, tile);
    f.state.tilesRevision += 1;
    f.render();
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(false);
    expect(document.querySelector("[data-afc-no-site]")).toBeNull();
  });

  it("offers a site once a capture hold runs out, with no change to the known land", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const f = fixture();
    for (const tile of f.state.tiles.values()) Object.assign(tile, { ownershipState: "FRONTIER", captureHoldUntil: 1_010_000 });
    f.state.tilesRevision += 1;
    f.update({ globalLosses: 1, requiredSince: 1000 });
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(true);
    clock.mockReturnValue(1_011_000);
    f.render();
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(false);
    clock.mockRestore();
  });

  it("uses the shared V2 action buttons when the V2 HUD is active", () => {
    document.body.classList.add("hud-v2");
    const f = fixture(); f.update({ globalLosses: 1, requiredSince: 1000 });
    expect(document.querySelector("[data-afc-choose]")?.classList.contains("v2s-btn-primary")).toBe(true);
    expect(document.querySelector("[data-afc-fight]")?.classList.contains("v2s-btn")).toBe(true);
    expect(document.querySelector("[data-afc-confirm]")?.classList.contains("v2s-btn-danger")).toBe(true);
  });

  it("keeps recovery at the edge after Continue fighting and updates affordability", () => {
    const f = fixture(10); f.update({ globalLosses: 1, requiredSince: 1000 });
    document.querySelector<HTMLButtonElement>("[data-afc-fight]")!.click();
    f.render();
    expect(document.querySelector(".afc-recovery-status")?.textContent).toContain("Requires 20 coin");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.querySelector(".afc-recovery-status-minimized")).not.toBeNull();
    expect(document.querySelector(".afc-recovery-cost-unaffordable")).not.toBeNull();
    f.state.gold = 20;
    f.render();
    expect(document.querySelector(".afc-recovery-cost-unaffordable")).toBeNull();
    expect(document.querySelector(".afc-recovery-status")?.textContent).toContain("Requires 20 coin");
    document.querySelector<HTMLButtonElement>(".afc-recovery-status")!.click();
    f.render();
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
  });

  it("updates affordability when income reaches the exact replacement price", () => {
    const f = fixture(19.5); f.update({ globalLosses: 1, requiredSince: 1000 });
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(true);
    f.state.gold = 20;
    f.render();
    expect(document.querySelector<HTMLButtonElement>("[data-afc-choose]")?.disabled).toBe(false);
  });

  it("requires a second explicit action to withdraw and keeps confirmation through HUD updates", () => {
    const f = fixture(); f.update({ globalLosses: 1, requiredSince: 1000 });
    document.querySelector<HTMLButtonElement>("[data-afc-withdraw]")!.click();
    expect(f.send).not.toHaveBeenCalled();
    f.render();
    expect(document.querySelector<HTMLElement>("[data-afc-withdraw-confirm]")?.hidden).toBe(false);
    document.querySelector<HTMLButtonElement>("[data-afc-confirm]")!.click();
    expect(f.send).toHaveBeenCalledWith({ type: "WITHDRAW_AND_REDEPLOY" });
  });

  it("shows the pending landing countdown and clears recovery after touchdown", () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const f = fixture(); f.update({ globalLosses: 1, requiredSince: 1000, pending: { x: 10, y: 10, cost: 20, arrivesAt: 61000, commandId: "order" } });
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(document.body.textContent).toContain("60s");
    vi.advanceTimersByTime(1000);
    expect(document.body.textContent).toContain("59s");
    f.update({ globalLosses: 1 });
    expect(document.getElementById("afc-recovery-ui")).toBeNull();
  });
});

it("disables fabrication actions while preserving fighting and AFC recovery", () => {
  const actions = gateAfcConstructionActions([
    { id: "build_palisade", label: "Build fort" }, { id: "build_afc", label: "Call down AFC" }, { id: "launch_attack", label: "Attack" }
  ], { globalLosses: 1, requiredSince: 1000 });
  expect(actions[0]).toMatchObject({ disabled: true, disabledReason: "Call down a new AFC to continue construction" });
  expect(actions[1]?.disabled).toBeUndefined();
  expect(actions[2]?.disabled).toBeUndefined();
});

it("does not clear an upgrade selection when the global AFC quote changes", () => {
  const state = createInitialState();
  state.pendingDomainUnlockId = "afc-exchequer-1";
  applyDomainUpdateMessage({ afcRecoveryOnly: true, gold: 80, afcRecovery: { globalLosses: 10 } }, state,
    { clearQueuedDevelopmentDispatchPending: vi.fn(), renderHud: vi.fn() });
  expect(state.pendingDomainUnlockId).toBe("afc-exchequer-1");
  expect(state.afcRecovery?.globalLosses).toBe(10);
  expect(state.gold).toBe(80);
});

it("blocks a fort at a town inside a relic's nine tiles while allowing a build that uses a different plot", () => {
  const { state } = fixture();
  state.tiles.set("9,9", { x: 9, y: 9, terrain: "LAND", naturalWonder: { type: "WARPRESS" } });
  const town = { ...state.tiles.get("10,10")!, town: {
    type: "MARKET" as const,
    populationTier: "TOWN" as const,
    baseGoldPerMinute: 1, goldPerMinute: 1, cap: 100,
    supportCurrent: 1, supportMax: 2, isFed: true,
    population: 100, maxPopulation: 200,
    connectedTownCount: 0, connectedTownBonus: 0,
    hasManufactory: false, manufactoryActive: false,
    hasIncubationEngine: false, incubationEngineActive: false
  } };
  const actions = gateTileConstructionActions([
    { id: "build_palisade", label: "Build fort" },
    { id: "build_manufactory", label: "Build manufactory" }
  ], state, town);
  expect(actions[0]?.disabledReason).toBe("This tile is reserved by a relic");
  expect(actions[1]?.disabled).toBeUndefined();
});

describe("fortifying an AFC site", () => {
  const afcSite = () => {
    const { state } = fixture();
    state.tiles.set("11,11", { x: 11, y: 11, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", afc: { ownerId: "me" } } as never);
    state.tiles.set("12,11", { x: 12, y: 11, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED" });
    return state;
  };
  const menu = (): Parameters<typeof gateTileConstructionActions>[0] => [
    { id: "build_fortification", label: "Fortify" },
    { id: "build_siege_camp", label: "Siege" }
  ];

  it("keeps Fortify open on the AFC itself while other builds stay reserved", () => {
    const state = afcSite();
    const actions = gateTileConstructionActions(menu(), state, state.tiles.get("11,11")!);
    expect(actions.find(action => action.id === "build_fortification")?.disabled).toBeUndefined();
    expect(actions.find(action => action.id === "build_siege_camp")?.disabledReason).toBe("This tile is reserved by an AFC");
  });

  it("keeps Fortify reserved on the AFC's footprint tiles", () => {
    const state = afcSite();
    const actions = gateTileConstructionActions(menu(), state, state.tiles.get("12,11")!);
    expect(actions.find(action => action.id === "build_fortification")?.disabledReason).toBe("This tile is reserved by an AFC");
  });

  it("keeps relic sites closed to forts", () => {
    const state = afcSite();
    state.tiles.set("11,11", { x: 11, y: 11, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", naturalWonder: { type: "WARPRESS" } } as never);
    const actions = gateTileConstructionActions(menu(), state, state.tiles.get("11,11")!);
    expect(actions[0]?.disabledReason).toBe("This tile is reserved by a relic");
  });
});
