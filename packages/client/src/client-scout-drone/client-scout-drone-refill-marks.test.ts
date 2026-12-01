// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { ScoutDroneFlight } from "@border-empires/shared";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { renderScoutDroneHud, scoutReportChips } from "./client-scout-drone-hud.js";
import { createInitialScoutDroneState, handleScoutDroneMessage } from "./client-scout-drone-state.js";
import { SCOUT_REFILL_PULSE_MS, scoutRefillChargeLabel, scoutReportPaidTowns } from "./client-scout-drone-refill-notice.js";

// Owner decision 2026-11-30: a newly seen town gives back a drone charge. Beyond the notice, the Explore pill
// flashes "+1" and the landing report's Town chip says how many of its towns paid ("+1 charge").
const identity = (t: number): number => t;
const charges = { max: 8, refillMs: 4 * 60 * 60_000, usedAt: [100] };
const granted = (x: number, y: number) => ({ type: "SCOUT_CHARGE_GRANTED", reason: "TOWN_FOUND", x, y, charges });
const wireFlight = { launchedAt: 10_000, landsAt: 190_000, targetX: 12, targetY: 4, turnIndex: 1, endReason: "TARGET", steps: [{ x: 1, y: 1, at: 10_000 }, { x: 12, y: 4, at: 190_000 }] };
const landing = (towns: Array<{ x: number; y: number }>) => ({
  type: "SCOUT_DRONE",
  flight: null,
  report: {
    targetX: 12, targetY: 4, towns: towns.length, docks: 0, waystations: 0, watchtowers: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [],
    sites: { towns, docks: [], waystations: [], watchtowers: [], planetaryDefense: [], resources: {}, empires: {} }
  }
});

const baseState = () => {
  const state = createInitialState();
  state.me = "me";
  state.authSessionReady = true;
  state.mapPrep = null;
  state.changelog.open = false;
  state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "me", afc: { ownerId: "me", status: "active" } } as Tile);
  return state;
};
const flight: ScoutDroneFlight = { endReason: "TARGET", launchedAt: 0, landsAt: 200_000, targetX: 5, targetY: 1, turnIndex: 1, steps: [{ x: 1, y: 1, at: 0 }, { x: 5, y: 1, at: 200_000 }] };
const deps = (now: number) => ({ send: vi.fn(() => true), rerender: vi.fn(), focus: vi.fn(), now: () => now });

describe("the Explore pill's +1", () => {
  it("flashes when a charge is granted, then goes", () => {
    const state = baseState();
    state.scoutDroneFlight = { ...flight };
    state.scoutRefillNotice = { count: 1, at: 5_000 };
    renderScoutDroneHud(state, deps(5_100));
    const gain = () => document.querySelector<HTMLElement>("#scout-drone-pill .sdp-pill .sdp-gain");
    expect(gain()?.textContent).toBe("+1");
    const first = gain();
    renderScoutDroneHud(state, deps(5_600));
    expect(gain()).toBe(first);
    // A second town while it shows restarts it.
    state.scoutRefillNotice = { count: 2, at: 5_700 };
    renderScoutDroneHud(state, deps(5_800));
    expect(gain()).not.toBe(first);
    expect(gain()?.textContent).toBe("+1");
    renderScoutDroneHud(state, deps(5_700 + SCOUT_REFILL_PULSE_MS));
    expect(gain()).toBeNull();
  });

  it("does not show without a grant", () => {
    const state = baseState();
    state.scoutDroneFlight = { ...flight };
    renderScoutDroneHud(state, deps(6_000));
    expect(document.querySelector("#scout-drone-pill .sdp-gain")).toBeNull();
  });
});

describe("towns that paid, on the landing report", () => {
  const stateWith = () => ({ ...createInitialScoutDroneState(), playerNames: new Map<string, string>() });

  it("counts the flight's towns that gave back a charge since it launched", () => {
    const state = stateWith();
    handleScoutDroneMessage(granted(40, 40), state, vi.fn(), vi.fn(), identity, 5_000); // before launch: not this flight's
    handleScoutDroneMessage({ type: "SCOUT_DRONE", flight: wireFlight }, state, vi.fn(), vi.fn(), identity, 10_000);
    handleScoutDroneMessage(granted(20, 3), state, vi.fn(), vi.fn(), identity, 60_000);
    handleScoutDroneMessage(landing([{ x: 20, y: 3 }, { x: 22, y: 5 }, { x: 40, y: 40 }]), state, vi.fn(), vi.fn(), identity, 190_000);
    expect(state.scoutDroneReport?.paidTowns).toBe(1);
  });

  it("marks none on a report this page saw no flight for (a reload)", () => {
    const state = stateWith();
    handleScoutDroneMessage(granted(20, 3), state, vi.fn(), vi.fn(), identity, 60_000);
    handleScoutDroneMessage(landing([{ x: 20, y: 3 }]), state, vi.fn(), vi.fn(), identity, 190_000);
    expect(state.scoutDroneReport?.paidTowns).toBeUndefined();
  });

  it("counts a town once, whether listed in the sites or spotted mid-flight", () => {
    const paid = new Map([["20,3", 60_000]]);
    expect(scoutReportPaidTowns(paid, [{ x: 20, y: 3 }, { x: 20, y: 3 }], 10_000)).toBe(1);
    expect(scoutReportPaidTowns(paid, [{ x: 20, y: 3 }], 70_000)).toBe(0);
  });

  it("puts \"+1 charge\" on the Town chip", () => {
    expect(scoutRefillChargeLabel(1)).toBe("+1 charge");
    expect(scoutRefillChargeLabel(2)).toBe("+2 charges");
    const report = { targetX: 12, targetY: 4, towns: 2, docks: 1, waystations: 0, watchtowers: 0, resourceTiles: 0, planetaryDefenseTiles: 0, empiresSighted: [], at: 1_000 };
    expect(scoutReportChips({ ...report, paidTowns: 1 }).find((chip) => chip.kind === "town")?.paid).toBe(1);
    expect(scoutReportChips(report).find((chip) => chip.kind === "town")?.paid).toBeUndefined();
    const state = baseState();
    state.scoutDroneReport = { ...report, paidTowns: 1, at: 20_000 };
    renderScoutDroneHud(state, deps(20_500));
    const chips = Array.from(document.querySelectorAll("#scout-report-card .srs-chip"));
    const town = chips.find((chip) => chip.textContent?.includes("Towns"));
    expect(town?.querySelector(".srs-chip-paid")?.textContent).toBe("+1 charge");
    expect(document.querySelectorAll("#scout-report-card .srs-chip-paid")).toHaveLength(1);
  });
});
