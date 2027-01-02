import { manifestGoldCost } from "@border-empires/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { manifestDetailHtml, manifestHeadRightHtml, manifestTreeHtml, ownedWithPending } from "../client-hud-v2/client-hud-v2-manifest.js";
import { chooseTechFromUi, type PlayerActionDeps } from "../client-player-actions.js";
import type { RealtimeSocket } from "../client-socket-types.js";
import { createInitialState } from "../client-state/client-state.js";
import type { TechInfo } from "../client-types.js";
import { clearTechCommissionOnError, expireStaleTechCommission, pendingTechCommissionId, TECH_COMMISSION_DOUBT_MS, TECH_COMMISSION_PENDING_TIMEOUT_MS } from "./client-tech-commission.js";

const tooling: TechInfo = {
  id: "industrial-tooling",
  name: "Industrial Tooling Module",
  tier: 1,
  branch: "economy",
  prereqIds: [],
  description: "",
  mods: {},
  requirements: { gold: 40, resources: {}, canResearch: true }
};

const depsFor = (state: ReturnType<typeof createInitialState>, ws: Pick<RealtimeSocket, "readyState" | "send">): PlayerActionDeps => ({
  state,
  techPickEl: { value: "" } as HTMLSelectElement,
  ws: ws as RealtimeSocket,
  wsUrl: "ws://example.test/game",
  setAuthStatus: vi.fn(),
  syncAuthOverlay: vi.fn(),
  pushFeed: vi.fn(),
  renderHud: vi.fn(),
  sendGameMessage: vi.fn()
});

const setup = (readyState = 1) => {
  const state = createInitialState();
  state.techCatalog = [tooling];
  state.techChoices = [tooling.id];
  state.authSessionReady = true;
  const send = vi.fn();
  const deps = depsFor(state, { readyState, send });
  const commission = (): void => chooseTechFromUi(tooling.id, deps);
  return { state, send, commission };
};

describe("Manifest commission in flight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  // Regression: a CHOOSE_TECH the gateway turned away (rate limit) gets no TECH_* answer, so the commission stayed
  // pending for the rest of the connection and every later Commission tap did nothing.
  it("lets the player commission again once a turned-away order times out", () => {
    const { state, send, commission } = setup();
    commission();
    clearTechCommissionOnError(state, "COMMAND_RATE_LIMITED");
    commission();
    expect(send).toHaveBeenCalledTimes(1);
    vi.setSystemTime(1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS);
    commission();
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("stops waiting for a reply that never comes", () => {
    const { state, send, commission } = setup();
    commission();
    vi.setSystemTime(1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS);
    commission();
    expect(send).toHaveBeenCalledTimes(2);
    expect(state.pendingTechUnlockId).toBe(tooling.id);
    expect(state.pendingTechUnlockAt).toBe(1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS);
  });

  it("refuses a second tap while waiting, with an alert the new HUD shows", () => {
    const { state, send, commission } = setup();
    commission();
    commission();
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.captureAlert?.title).toBe("Already commissioning");
  });

  it("alerts instead of failing silently while disconnected", () => {
    const { state, send, commission } = setup(3);
    commission();
    expect(send).not.toHaveBeenCalled();
    expect(state.captureAlert?.detail).toContain("disconnected");
  });

  // Errors that can't be tied to CHOOSE_TECH must not free a second send: SIMULATION_UNAVAILABLE can follow a command
  // the simulation still applies, and a rate limit or BAD_COMMAND may be about another action.
  it("keeps waiting through errors it can't tie to the commission", () => {
    const { state, commission } = setup();
    commission();
    for (const code of ["LOCKED", "COMMAND_RATE_LIMITED", "BAD_COMMAND", "SIMULATION_UNAVAILABLE"]) clearTechCommissionOnError(state, code);
    expect(state.pendingTechUnlockId).toBe(tooling.id);
    clearTechCommissionOnError(state, "TECH_INVALID");
    expect(state.pendingTechUnlockId).toBe("");
  });

  it("clears a timed-out commission for the panels that read the flag directly", () => {
    const { state, commission } = setup();
    commission();
    expireStaleTechCommission(state, 1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS - 1);
    expect(state.pendingTechUnlockId).toBe(tooling.id);
    expireStaleTechCommission(state, 1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS);
    expect(state.pendingTechUnlockId).toBe("");
  });

  // Six-player playtest 2026-12-30 (pt-grandparent): "Commissioned" with a green tick undid itself twice, with no message.
  it("stops reading as done while the server is slow, and says so when no answer comes", () => {
    const { state, commission } = setup();
    commission();
    expireStaleTechCommission(state, 1_000_000 + TECH_COMMISSION_DOUBT_MS - 1);
    expect(state.pendingTechUnlockInDoubt).toBe(false);
    expireStaleTechCommission(state, 1_000_000 + TECH_COMMISSION_DOUBT_MS);
    expect(state.pendingTechUnlockInDoubt).toBe(true);
    expect(state.captureAlert).toBeUndefined();
    expireStaleTechCommission(state, 1_000_000 + TECH_COMMISSION_PENDING_TIMEOUT_MS);
    expect(state.captureAlert).toMatchObject({ title: "Not commissioned", detail: expect.stringContaining(tooling.name) });
  });

  // Regression: a commission sat on "Commissioning…" for as long as a busy server took to answer (about 3 seconds).
  it("shows a commission as done at once, and takes it back if the server refuses", () => {
    const { state, commission } = setup();
    const forge: TechInfo = { ...tooling, id: "masonry", name: "Titanium Forge Module" };
    const input = (selectedId: string) => {
      const pendingId = pendingTechCommissionId(state, Date.now());
      return { techs: [tooling, forge], owned: ownedWithPending(state.techIds, pendingId), pendingId, selectedId, closedLanes: new Set<string>(), gold: 100, choices: new Set([tooling.id, forge.id]), afcTier: 0 };
    };
    commission();
    expect(manifestDetailHtml(input(tooling.id))).toContain(">Commissioned</button>");
    expect(manifestTreeHtml(input(tooling.id))).toContain("Industrial Tooling Module, commissioned");
    // The header already counts it, at the raised price the server will charge next: 40 Coin was the second Manifest's price.
    expect(manifestHeadRightHtml(input(tooling.id))).toContain("1 / 2");
    expect(manifestHeadRightHtml(input(tooling.id))).toContain(`Next <b>${manifestGoldCost(2).toLocaleString("en-US")} Coin</b>`);
    // Another Manifest can't be sent until the first is confirmed, and doesn't quote the old price.
    expect(manifestDetailHtml(input(forge.id))).toContain("Confirming last order…");
    expect(manifestDetailHtml(input(forge.id))).not.toContain("data-v2-manifest-commission");
    clearTechCommissionOnError(state, "TECH_INVALID");
    expect(manifestDetailHtml(input(tooling.id))).toContain(`data-v2-manifest-commission="${tooling.id}"`);
  });

  // Regression: on a phone the requirement sat under the unlock chips, scrolled out of the short detail card.
  it("puts what a locked Manifest needs above its unlocks", () => {
    const dossier: TechInfo = { ...tooling, id: "astral-dock", name: "Astral Dock Dossier", prereqIds: [tooling.id], requirements: { gold: 40, resources: {}, canResearch: false } };
    const html = manifestDetailHtml({ techs: [tooling, dossier], owned: new Set<string>(), selectedId: dossier.id, closedLanes: new Set<string>(), gold: 100, choices: new Set([tooling.id]), afcTier: 0 });
    expect(html.match(/Requires Industrial Tooling/g)).toHaveLength(1);
    expect(html.indexOf("Requires Industrial Tooling")).toBeLessThan(html.indexOf("v2m-chips"));
  });
});
