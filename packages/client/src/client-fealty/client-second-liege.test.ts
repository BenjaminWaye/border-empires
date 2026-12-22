// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installDiplomacyOfferDock } from "../client-diplomacy-offer-dock/client-diplomacy-offer-dock.js";
import { createInitialState } from "../client-state/client-state.js";
import { SCREEN_HOST_ID, type HudV2Deps } from "../client-hud-v2/client-hud-v2-context.js";
import { closeScreen, openScreen, screenClick } from "../client-hud-v2/client-hud-v2-screens.js";

const NOTE = "Already sworn to Ada. Accepting adds another liege.";
const ACCEPT = { type: "ALLIANCE_ACCEPT", requestId: "f1", confirmedResourceSupply: true };
const CONFIRM_WINDOW_MS = 10_000;
// Each test starts well past the last one, so its armed taps and sent accepts have run out.
let clock = 1_000_000;

/** Bo's offer; `liege` is who it names. `sworn`: you already serve Ada. */
const stateWith = ({ liege = "bo", sworn = true }: { liege?: string; sworn?: boolean } = {}) => {
  const state = createInitialState();
  state.me = "me";
  state.playerNames.set("ada", "Ada");
  state.playerNames.set("bo", "Bo");
  state.allies = ["ada"];
  state.allianceFealty = { ada: { liegePlayerId: sworn ? "ada" : "me" } } as typeof state.allianceFealty;
  state.incomingAllianceRequests = [{ id: "f1", fromPlayerId: "bo", toPlayerId: "me", fromName: "Bo", createdAt: 0, fealty: { liegePlayerId: liege } }] as unknown as typeof state.incomingAllianceRequests;
  return state;
};

const dock = (state: ReturnType<typeof stateWith>) => {
  const send = vi.fn(() => true);
  installDiplomacyOfferDock({ state, sendGameMessage: send });
  const root = document.getElementById("diplomacy-offer-dock")!;
  return { send, root, accept: () => root.querySelector<HTMLButtonElement>('[data-offer-action="accept"]')! };
};

let closeList: (() => void) | undefined;
const list = (state: ReturnType<typeof stateWith>) => {
  document.body.innerHTML = `<div id="${SCREEN_HOST_ID}"></div>`;
  const send = vi.fn(() => true);
  const deps = {
    state, sendGameMessage: send, renderHud: vi.fn(), requestViewRefresh: vi.fn(), wrapX: (x: number) => x, wrapY: (y: number) => y,
    setActivePanel: vi.fn(), actionFlow: { hideTileActionMenu: vi.fn() }, ownerColor: () => "#888888"
  } as unknown as HudV2Deps;
  openScreen(deps, "diplomacy");
  closeList = () => closeScreen(deps);
  const accept = () => document.querySelector<HTMLElement>("[data-v2-dip-accept]")!;
  return { send, deps, root: document.getElementById(SCREEN_HOST_ID)!, accept, tap: () => screenClick(deps, accept()) };
};

beforeEach(() => {
  vi.useFakeTimers();
  clock += 1_000_000;
  vi.setSystemTime(clock);
});
afterEach(() => {
  closeList?.();
  closeList = undefined;
  vi.useRealTimers();
  document.body.innerHTML = "";
  window.localStorage.clear();
});

describe("accepting a demand for fealty while already sworn", () => {
  it("names your liege on the offer dock and needs a second tap", () => {
    const { send, root, accept } = dock(stateWith());
    expect(root.textContent).toContain(NOTE);
    accept().click();
    expect(send).not.toHaveBeenCalled();
    expect(accept().textContent).toBe("Confirm");
    expect(accept().title).toContain(NOTE);
    accept().click();
    expect(send).toHaveBeenCalledWith(ACCEPT, expect.any(String));
  });

  it("names your liege in the Diplomacy list and needs a second tap", () => {
    const { send, root, accept, tap } = list(stateWith());
    expect(root.textContent).toContain(NOTE);
    tap();
    expect(send).not.toHaveBeenCalledWith(ACCEPT, expect.any(String));
    expect(accept().textContent).toBe("Confirm");
    tap();
    expect(send).toHaveBeenCalledWith(ACCEPT, expect.any(String));
  });

  it("disarms the Diplomacy list's Accept when the second tap comes too late", () => {
    const { send, tap } = list(stateWith());
    tap();
    vi.setSystemTime(clock + CONFIRM_WINDOW_MS + 1);
    tap();
    expect(send).not.toHaveBeenCalledWith(ACCEPT, expect.any(String));
  });

  // Review of #3368: neither demand showed a warning until the first accept was answered.
  const twoDemands = () => {
    const state = stateWith({ sworn: false });
    state.playerNames.set("cy", "Cy");
    state.incomingAllianceRequests.push({ ...state.incomingAllianceRequests[0]!, id: "f2", fromPlayerId: "cy", fromName: "Cy", fealty: { liegePlayerId: "cy" } } as (typeof state.incomingAllianceRequests)[number]);
    return state;
  };
  const SECOND = { ...ACCEPT, requestId: "f2" };

  it("warns on the dock while another demand's accept is unanswered", () => {
    const { send, root } = dock(twoDemands());
    const accept = (id: string) => root.querySelector<HTMLButtonElement>(`[data-offer-action="accept"][data-offer-id="${id}"]`)!;
    accept("f1").click();
    expect(send).toHaveBeenCalledWith(ACCEPT, expect.any(String));
    expect(root.textContent).toContain("Already swearing to Bo. Accepting adds another liege.");
    accept("f2").click();
    expect(send).not.toHaveBeenCalledWith(SECOND, expect.any(String));
  });

  it("shows Sending in the Diplomacy list, and warns on the next demand", () => {
    const { send, root, deps } = list(twoDemands());
    const accept = (id: string) => root.querySelector<HTMLButtonElement>(`[data-v2-dip-accept][data-request-id="${id}"]`)!;
    screenClick(deps, accept("f1"));
    expect(accept("f1").textContent).toBe("Sending…");
    expect(accept("f1").disabled).toBe(true);
    screenClick(deps, accept("f2"));
    expect(send).not.toHaveBeenCalledWith(SECOND, expect.any(String));
    expect(root.textContent).toContain("Already swearing to Bo.");
  });

  it("warns once the bond arrives while the offer is already on the dock", () => {
    const state = stateWith({ sworn: false });
    const { root } = dock(state);
    expect(root.textContent).not.toContain("Already sworn");
    state.allianceFealty = { ada: { liegePlayerId: "ada" } } as typeof state.allianceFealty;
    vi.advanceTimersByTime(1_000);
    expect(root.textContent).toContain(NOTE);
  });

  it.each([
    ["a House swearing to you", { liege: "me" }],
    ["a demand when you are only a liege yourself", { sworn: false }]
  ])("accepts %s in one tap, with no warning", (_label, setup) => {
    const onDock = dock(stateWith(setup));
    expect(onDock.root.textContent).not.toContain("Already sworn");
    onDock.accept().click();
    expect(onDock.send).toHaveBeenCalledWith(ACCEPT, expect.any(String));

    const inList = list(stateWith(setup));
    expect(inList.root.textContent).not.toContain("Already sworn");
    inList.tap();
    expect(inList.send).toHaveBeenCalledWith(ACCEPT, expect.any(String));
  });
});
