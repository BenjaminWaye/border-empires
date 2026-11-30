// @vitest-environment happy-dom
// First-15 round 2 (pt-diplomat): the alliance button read "Alliance" for House
// Umberly, yet the answer came back "Fealty refused" and the Chronicle said
// "You offered House Umberly your fealty". The button's label and what was
// recorded came from two size reads. The offer now sends the side the player
// pressed. Owner, 2026-11-29: every offer is fealty, Swear or Demand, never an
// equal alliance.
import { afterEach, describe, expect, it, vi } from "vitest";

import type { FealtyLookup, FealtyStanding } from "../client-fealty/client-fealty.js";
import { closeDiplomacyTradeScreen, openDiplomacyTradeScreen } from "./client-diplomacy-trade.js";
import { offerRequest } from "./client-diplomacy-offer-request.js";

const openAllianceDeal = (fealtyWith: FealtyLookup | undefined) => {
  const send = vi.fn().mockReturnValue(true);
  openDiplomacyTradeScreen({ targetName: "House Umberly", targetPlayerId: "umberly", kind: "alliance", durationHours: 12 }, { send, ownHoldings: () => ({ gold: 10 }), ...(fealtyWith ? { fealtyWith } : {}) });
  const overlay = document.querySelector<HTMLElement>(".diplomacy-trade-overlay")!;
  return { send, overlay };
};

const sentAlliance = (send: ReturnType<typeof vi.fn>) =>
  send.mock.calls.map(([payload]) => payload as { type: string; fealtyStanding?: string }).find((payload) => payload.type === "ALLIANCE_REQUEST");

describe("a fealty offer sends the side its button said", () => {
  afterEach(() => closeDiplomacyTradeScreen());

  it("offers both Swear fealty and Demand fealty toward any House, and no equal Alliance", () => {
    const { overlay } = openAllianceDeal(undefined);
    const labels = Array.from(overlay.querySelectorAll<HTMLButtonElement>('[data-trade-kind^="alliance"]')).map((button) => button.textContent);
    expect(labels).toEqual(["Swear fealty", "Demand fealty"]);
    expect(overlay.textContent).not.toMatch(/\bAlliance\b/);
  });

  it.each<[FealtyStanding, FealtyStanding]>([
    ["SWEAR", "DEMAND"],
    ["DEMAND", "SWEAR"]
  ])("starts on %s by size, and the player can switch to %s whatever the sizes", (start, other) => {
    const { send, overlay } = openAllianceDeal(() => start);
    expect(overlay.querySelector(`[data-trade-kind="alliance:${start}"]`)?.getAttribute("aria-pressed")).toBe("true");
    overlay.querySelector<HTMLButtonElement>(`[data-trade-kind="alliance:${other}"]`)!.click();
    expect(overlay.querySelector(`[data-trade-kind="alliance:${other}"]`)?.getAttribute("aria-pressed")).toBe("true");
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe(other);
  });

  it("never sends an equal standing: with no sizes to go on it starts on Swear fealty", () => {
    const { send, overlay } = openAllianceDeal(undefined);
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe("SWEAR");
  });

  it("keeps the side the player picked when sizes change before sending", () => {
    let standing: FealtyStanding = "SWEAR";
    const { send, overlay } = openAllianceDeal(() => standing);
    overlay.querySelector<HTMLButtonElement>('[data-trade-kind="alliance:SWEAR"]')!.click();
    standing = "DEMAND";
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe("SWEAR");
  });
});

describe("offerRequest", () => {
  const base = { targetName: "Priya", targetPlayerId: "p1", durationHours: 24 as const, terms: { give: { gold: 0 }, ask: { gold: 0 } }, counters: undefined, resourceCounters: undefined, note: {}, fealty: "SWEAR" as const };

  it("carries the standing only on an alliance", () => {
    expect(offerRequest({ ...base, kind: "alliance" }).payload).toEqual({ type: "ALLIANCE_REQUEST", targetPlayerName: "Priya", targetPlayerId: "p1", fealtyStanding: "SWEAR" });
    expect(offerRequest({ ...base, kind: "truce", note: { note: "Truce while we both grow?" } }).payload).toEqual({
      type: "TRUCE_REQUEST", targetPlayerName: "Priya", targetPlayerId: "p1", durationHours: 24, note: "Truce while we both grow?"
    });
  });
});
