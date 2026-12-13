// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DukeApi } from "./client-duke-api.js";
import { mountDukeController } from "./client-duke-panel.js";
import { H, NOW, buildOption, dukeStatus, dukeSystem } from "./client-duke-fixtures.js";
import type { DukeStatus } from "./client-duke-types.js";

afterEach(() => {
  document.body.innerHTML = "";
});

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

const setup = async (status: DukeStatus | "not-a-duke" = dukeStatus(), apiPatch: Partial<DukeApi> = {}) => {
  const screen = document.createElement("div");
  const panel = document.createElement("div");
  document.body.append(screen, panel);
  let current = status;
  const ok = async () => ({ ok: true as const });
  const api: DukeApi = {
    fetchStatus: vi.fn(async () => (current === "not-a-duke" ? { notADuke: true } : { status: current })),
    build: vi.fn(ok),
    cancelBuild: vi.fn(ok),
    order: vi.fn(ok),
    answerOffer: vi.fn(ok),
    moveAgainstCourt: vi.fn(ok),
    holdCourt: vi.fn(ok),
    declareGrievance: vi.fn(ok),
    answerWrit: vi.fn(ok),
    lendFleet: vi.fn(ok),
    ...apiPatch
  };
  const openPanel = vi.fn();
  const seen: Array<DukeStatus | undefined> = [];
  const controller = mountDukeController(screen, panel, {
    wsUrl: "wss://example.test",
    getIdToken: async () => "t",
    getTargetOptions: () => [{ seasonId: "season-b", label: "Kel" }],
    openPanel,
    now: () => NOW,
    api,
    onStatus: (s) => seen.push(s),
    refreshIntervalMs: 3_600_000
  });
  await controller.refresh();
  return { screen, panel, api, controller, openPanel, seen, setStatus: (s: DukeStatus) => (current = s) };
};

const click = (root: HTMLElement, selector: string): void => root.querySelector<HTMLElement>(selector)!.click();
const surveyed = { seasonId: "season-b", label: "Kel", stability: 80, defenderHull: null, at: NOW, live: true };

describe("HUD", () => {
  it("shows for a Duke and hides for someone who isn't one", async () => {
    const duke = await setup();
    expect(duke.screen.querySelector<HTMLElement>("[data-duke-hud]")!.hidden).toBe(false);
    expect(duke.controller.isDuke()).toBe(true);
    const stranger = await setup("not-a-duke");
    expect(stranger.screen.querySelector<HTMLElement>("[data-duke-hud]")!.hidden).toBe(true);
    expect(stranger.controller.isDuke()).toBe(false);
  });
  it("reports every refreshed status to onStatus, and undefined for a non-Duke", async () => {
    const duke = await setup();
    expect(duke.seen[0]?.influence).toBe(12);
    const stranger = await setup("not-a-duke");
    expect(stranger.seen[0]).toBeUndefined();
  });
  it("pressing an attention line opens the panel on that planet; Court items open the Court tab", async () => {
    const status = dukeStatus({
      systems: [dukeSystem(), dukeSystem({ seasonId: "s2", label: "Vex" })],
      attention: [
        { kind: "ORDER_READY", severity: "NOTICE", seasonId: "s2", label: "Vex", at: null },
        { kind: "COURT_OFFER", severity: "URGENT", seasonId: null, label: "The Court", at: null }
      ]
    });
    const { screen, panel, openPanel } = await setup(status);
    click(screen, '[data-duke-attention="ORDER_READY"]');
    expect(openPanel).toHaveBeenCalledTimes(1);
    expect(panel.textContent).toContain("Vex");
    expect(panel.querySelector('[data-duke-system="s2"]')).not.toBeNull();
    click(screen, '[data-duke-attention="COURT_OFFER"]');
    expect(panel.querySelector("[data-duke-court]")).not.toBeNull();
  });
});

describe("one panel, three entry points", () => {
  it("starts on the planet; showTab swaps in Court and Log, with no tab bar to switch by hand", async () => {
    const { panel, controller } = await setup();
    expect(panel.querySelector("[data-duke-system]")).not.toBeNull();
    expect(panel.querySelector("[role=tablist]")).toBeNull();
    expect(panel.querySelector("[data-duke-title]")!.textContent).toContain("Aurelia");
    controller.showTab("COURT");
    expect(panel.querySelector("[data-duke-petition]")).not.toBeNull();
    controller.showTab("LOG");
    expect(panel.querySelector("[data-duke-digest]")).not.toBeNull();
    controller.showTab("SYSTEM");
    expect(panel.querySelector("[data-duke-build]")).not.toBeNull();
  });
  it("showSystem opens the panel on a planet you press on the map", async () => {
    const two = dukeStatus({ systems: [dukeSystem(), dukeSystem({ seasonId: "s2", label: "Vex" })] });
    const { panel, controller, openPanel } = await setup(two);
    controller.showSystem("s2");
    expect(openPanel).toHaveBeenCalled();
    expect(panel.querySelector('[data-duke-system="s2"]')).not.toBeNull();
  });
  it("pressing a ship shows its order form; pressing it again hides it", async () => {
    const { panel } = await setup(dukeStatus({ systems: [dukeSystem({ fighters: [100], probeStock: 1 })] }));
    expect(panel.querySelector("[data-duke-raid-target]")).toBeNull();
    click(panel, '[data-duke-ship="FIGHTER"]');
    expect(panel.querySelector("[data-duke-raid-target]")).not.toBeNull();
    click(panel, '[data-duke-ship="PROBE"]');
    expect(panel.querySelector("[data-duke-raid-target]")).toBeNull();
    expect(panel.querySelector("[data-duke-probe-target]")).not.toBeNull();
    click(panel, '[data-duke-ship="PROBE"]');
    expect(panel.querySelector("[data-duke-probe-target]")).toBeNull();
  });
});

describe("actions send exactly what was pressed, for the planet shown", () => {
  it("build options", async () => {
    const { panel, api } = await setup();
    click(panel, '[data-duke-build="FIGHTER"]');
    click(panel, '[data-duke-build="PROBE"]');
    await flush();
    expect(api.build).toHaveBeenNthCalledWith(1, "s1", { kind: "FIGHTER" });
    expect(api.build).toHaveBeenNthCalledWith(2, "s1", { kind: "PROBE" });
  });
  it("developing a body sends its index", async () => {
    const { panel, api } = await setup();
    click(panel, '[data-duke-develop="0"]');
    await flush();
    expect(api.build).toHaveBeenCalledWith("s1", { kind: "DEVELOP", bodyIndex: 0 });
  });
  it("Fortify is an instant order", async () => {
    const { panel, api } = await setup();
    click(panel, "[data-duke-fortify]");
    await flush();
    expect(api.build).toHaveBeenCalledWith("s1", { kind: "FORTIFY" });
  });
  it("cancel", async () => {
    const busy = dukeStatus({ systems: [dukeSystem({ slot: { kind: "FIGHTER", label: "Fighter", startedAt: NOW - H, completesAt: NOW + 3 * H } })] });
    const { panel, api } = await setup(busy);
    click(panel, "[data-duke-cancel-build]");
    await flush();
    expect(api.cancelBuild).toHaveBeenCalledWith("s1");
  });
  it("a Probe launches from the planet at the chosen target and deselects", async () => {
    const { panel, api } = await setup(dukeStatus({ systems: [dukeSystem({ probeStock: 1 })] }));
    click(panel, '[data-duke-ship="PROBE"]');
    click(panel, '[data-duke-order-launch="PROBE"]');
    await flush();
    expect(api.order).toHaveBeenCalledWith("s1", { kind: "PROBE", targetSeasonId: "season-b" });
    expect(panel.querySelector("[data-duke-probe-target]")).toBeNull();
  });
  it("a Fighter raids a surveyed system", async () => {
    const { panel, api } = await setup(dukeStatus({ systems: [dukeSystem({ fighters: [100] })], intel: [surveyed] }));
    click(panel, '[data-duke-ship="FIGHTER"]');
    click(panel, '[data-duke-order-launch="RAID"]');
    await flush();
    expect(api.order).toHaveBeenCalledWith("s1", { kind: "RAID", targetSeasonId: "season-b" });
  });
  it("answers the Court offer and wagers against the Court", async () => {
    const offer = dukeStatus({ court: { ...dukeStatus().court, offer: { status: "PENDING", protectedUntil: null, moveLockedUntil: null } } });
    const { panel, api, controller } = await setup(offer);
    controller.showTab("COURT");
    click(panel, '[data-duke-offer-answer="accept"]');
    await flush();
    expect(api.answerOffer).toHaveBeenCalledWith(true);
    controller.showTab("COURT");
    expect(panel.querySelector("[data-duke-court-wager]")).toBeNull();
    click(panel, "[data-duke-court-open]");
    panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.value = "10";
    click(panel, "[data-duke-court-move]");
    await flush();
    expect(api.moveAgainstCourt).toHaveBeenCalledWith(10);
  });
  it("disabled options do nothing", async () => {
    const blocked = dukeStatus({ systems: [dukeSystem({ options: [buildOption({ blockedBy: "SLOT_BUSY" })] })] });
    const { panel, api } = await setup(blocked);
    click(panel, '[data-duke-build="FIGHTER"]');
    await flush();
    expect(api.build).not.toHaveBeenCalled();
  });
});

describe("failures", () => {
  it("show a plain-language message, never the raw code", async () => {
    const { panel } = await setup(dukeStatus(), { build: async () => ({ ok: false, code: "SLOT_BUSY" }) });
    click(panel, '[data-duke-build="FIGHTER"]');
    await flush();
    const message = panel.querySelector<HTMLElement>("[data-duke-message]")!;
    expect(message.hidden).toBe(false);
    expect(message.textContent).toContain("already building something");
    expect(message.textContent).not.toContain("SLOT_BUSY");
  });
  it("the Petition limit says when it opens again", async () => {
    const { panel, controller } = await setup(dukeStatus(), { moveAgainstCourt: async () => ({ ok: false, code: "DECREE_NOT_READY", availableAt: NOW + 26 * H }) });
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    click(panel, "[data-duke-court-move]");
    await flush();
    expect(panel.querySelector("[data-duke-message]")!.textContent).toMatch(/1d 2h/);
  });
  it("network failures show their own message", async () => {
    const { panel } = await setup(dukeStatus(), { build: async () => ({ ok: false, code: "NETWORK", message: "Could not reach the server. Try again." }) });
    click(panel, '[data-duke-build="PROBE"]');
    await flush();
    expect(panel.querySelector("[data-duke-message]")!.textContent).toBe("Could not reach the server. Try again.");
  });
});

describe("a system that is not yours", () => {
  const target = { seasonId: "season-b", label: "Unknown System", stateText: "Uncharted." };
  it("says what is known and how to learn more", async () => {
    const { panel, controller, openPanel } = await setup();
    controller.showTarget(target);
    expect(openPanel).toHaveBeenCalled();
    expect(panel.querySelector("[data-duke-title]")!.textContent).toContain("Unknown System");
    expect(panel.querySelector("[data-duke-target-intel]")!.textContent).toContain("nothing about its defences");
    expect(panel.textContent).toContain("Send a Probe");
  });
  it("shows the survey once a Probe has reported", async () => {
    const { panel, controller } = await setup(dukeStatus({ intel: [{ ...surveyed, defenderHull: null }] }));
    controller.showTarget({ ...target, label: "Kel" });
    expect(panel.querySelector("[data-duke-target-intel]")!.textContent).toContain("undefended");
    expect(panel.textContent).toContain("raid it");
  });
});

describe("Court wager slider", () => {
  const drag = (panel: HTMLElement, amount: string): void => {
    const wager = panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!;
    wager.value = amount;
    wager.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const moveButton = (panel: HTMLElement) => panel.querySelector<HTMLButtonElement>("[data-duke-court-move]")!;

  it("updates the amount, button and preview as you drag, and Cancel closes it", async () => {
    const { panel, controller } = await setup();
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    drag(panel, "12");
    expect(panel.querySelector("[data-duke-court-wager-preview]")!.textContent).toBe("Domain Weight +2.4 · Court Strength −2 or −3");
    expect(panel.querySelector("[data-duke-court-wager-value]")!.textContent).toBe("12 Influence");
    expect(moveButton(panel).textContent).toBe("Wager 12 Influence");
    click(panel, "[data-duke-court-cancel]");
    expect(panel.querySelector("[data-duke-court-wager]")).toBeNull();
  });
  it("disables Wager when the amount is no longer affordable", async () => {
    const duke = await setup();
    duke.controller.showTab("COURT");
    click(duke.panel, "[data-duke-court-open]");
    // While the slider has focus the refresh leaves the panel alone, so its max is stale.
    duke.panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.focus();
    duke.setStatus(dukeStatus({ influence: 8 }));
    await duke.controller.refresh();
    drag(duke.panel, "12");
    expect(moveButton(duke.panel).disabled).toBe(true);
    expect(duke.panel.querySelector("[data-duke-court-wager-preview]")!.textContent).toBe("You only have 8 Influence.");
  });
  it("sends one wager however fast you tap, and closes once it is accepted", async () => {
    const { panel, api, controller } = await setup();
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    drag(panel, "10");
    moveButton(panel).click();
    moveButton(panel).click();
    await flush();
    expect(api.moveAgainstCourt).toHaveBeenCalledTimes(1);
    expect(api.moveAgainstCourt).toHaveBeenCalledWith(10);
    expect(panel.querySelector("[data-duke-court-wager]")).toBeNull();
  });
  it("keeps Wager disabled through a refresh while the wager is in flight", async () => {
    let settle: (outcome: { ok: true }) => void = () => undefined;
    const { panel, controller } = await setup(dukeStatus(), { moveAgainstCourt: () => new Promise((resolve) => (settle = resolve)) });
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    moveButton(panel).click();
    await controller.refresh();
    expect(moveButton(panel).disabled).toBe(true);
    settle({ ok: true });
    await flush();
  });
  it("keeps the slider and your amount open when the wager is refused", async () => {
    const { panel, controller } = await setup(dukeStatus(), { moveAgainstCourt: async () => ({ ok: false, code: "INSUFFICIENT_INFLUENCE" }) });
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    drag(panel, "9");
    moveButton(panel).click();
    await flush();
    expect(panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.value).toBe("9");
    expect(moveButton(panel).disabled).toBe(false);
  });
  it("keeps your amount through a refresh, and closes when you change tab", async () => {
    const { panel, controller } = await setup();
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    drag(panel, "11");
    await controller.refresh();
    expect(panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.value).toBe("11");
    controller.showTab("LOG");
    controller.showTab("COURT");
    expect(panel.querySelector("[data-duke-court-wager]")).toBeNull();
  });
});

describe("refresh", () => {
  it("does not rebuild the panel under a focused input", async () => {
    const { panel, controller } = await setup();
    controller.showTab("COURT");
    click(panel, "[data-duke-court-open]");
    const wager = panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!;
    wager.focus();
    wager.value = "9";
    await controller.refresh();
    expect(panel.querySelector<HTMLInputElement>("[data-duke-court-wager]")!.value).toBe("9");
  });
  it("reflects new status after a refresh", async () => {
    const duke = await setup();
    duke.setStatus(dukeStatus({ attention: [] }));
    await duke.controller.refresh();
    expect(duke.screen.textContent).toContain("All quiet");
  });
});

describe("politics (§29)", () => {
  const politics = (patch: Partial<NonNullable<DukeStatus["politics"]>> = {}): NonNullable<DukeStatus["politics"]> => ({
    renown: 3,
    grievance: null,
    grievancesAgainstMe: [],
    writ: null,
    favor: { revoked: false, runawaySince: null },
    lent: [],
    rivals: [{ seasonId: "season-b", label: "House Alden", weight: 13, revoked: false, grievanceCost: 5, isAi: true }],
    ...patch
  });

  it("declares a grievance against the chosen rival", async () => {
    const { panel, api, controller } = await setup(dukeStatus({ politics: politics() }));
    controller.showTab("COURT");
    expect(panel.querySelector("[data-duke-grievances]")!.textContent).toContain("House Alden (AI)");
    panel.querySelector<HTMLButtonElement>("[data-duke-declare]")!.click();
    await flush();
    expect(api.declareGrievance).toHaveBeenCalledWith("season-b");
  });

  it("answers a Writ, and a waiting Writ opens the Court tab from the attention list", async () => {
    const writ = { kind: "STRIKE" as const, expiresAt: NOW + 2 * H, targetLabel: "Kel" };
    const attention = [{ kind: "WRIT_PENDING" as const, severity: "NOTICE" as const, seasonId: null, label: "A Court envoy", at: null }];
    const { screen, panel, api } = await setup(dukeStatus({ politics: politics({ writ }), attention }));
    expect(screen.textContent).toContain("A Court envoy is waiting for your answer.");
    screen.querySelector<HTMLElement>("[data-duke-attention]")!.click();
    expect(panel.querySelector("[data-duke-writ]")!.textContent).toContain("raid Kel");
    panel.querySelector<HTMLButtonElement>("[data-duke-writ-answer='decline']")!.click();
    await flush();
    expect(api.answerWrit).toHaveBeenCalledWith(false);
  });

  it("offers to lend a Fighter when the Court has turned a blind eye", async () => {
    const status = dukeStatus({ systems: [dukeSystem({ fighters: [100] })], politics: politics({ favor: { revoked: true, runawaySince: NOW - 8 * 24 * H } }) });
    const { panel, api, controller } = await setup(status);
    controller.showTab("COURT");
    panel.querySelector<HTMLButtonElement>("[data-duke-lend]")!.click();
    await flush();
    expect(api.lendFleet).toHaveBeenCalledWith("s1");
  });
});

describe("refresh ordering", () => {
  it("drops a status response that arrives after a newer one", async () => {
    type Fetched = { status?: DukeStatus; notADuke?: boolean; message?: string };
    let releaseOld: () => void = () => undefined;
    let calls = 0;
    const { controller, seen } = await setup(dukeStatus(), {
      fetchStatus: vi.fn((): Promise<Fetched> => {
        calls += 1;
        if (calls === 2) return new Promise((resolve) => (releaseOld = () => resolve({ status: dukeStatus({ influence: 1 }) })));
        return Promise.resolve({ status: dukeStatus({ influence: 99 }) });
      })
    });
    const slow = controller.refresh();
    await controller.refresh();
    releaseOld();
    await slow;
    expect(seen.at(-1)?.influence).toBe(99);
  });
});
