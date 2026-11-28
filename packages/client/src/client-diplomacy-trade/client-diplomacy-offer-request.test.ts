// @vitest-environment happy-dom
// First-15 round 2 (pt-diplomat): the alliance button read "Alliance" for House
// Umberly, yet the answer came back "Fealty refused" and the Chronicle said
// "You offered House Umberly your fealty". The button's label and what was
// recorded came from two size reads. The offer now sends the standing the
// button was rendered with.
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

describe("an alliance offer sends what its button said", () => {
  afterEach(() => closeDiplomacyTradeScreen());

  it.each<[FealtyStanding, string]>([
    ["ALLIANCE", "Alliance"],
    ["SWEAR", "Swear fealty"],
    ["DEMAND", "Demand fealty"]
  ])("a %s button sends that standing", (standing, label) => {
    const { send, overlay } = openAllianceDeal(() => standing);
    expect(overlay.querySelector('[data-trade-kind="alliance:0"]')?.textContent).toBe(label);
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe(standing);
  });

  it("sends \"Alliance\" when the screen had no sizes to word it from", () => {
    const { send, overlay } = openAllianceDeal(undefined);
    expect(overlay.querySelector('[data-trade-kind="alliance:0"]')?.textContent).toBe("Alliance");
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe("ALLIANCE");
  });

  it("sends the standing last rendered, not a fresh read taken at send time", () => {
    let standing: FealtyStanding = "ALLIANCE";
    const { send, overlay } = openAllianceDeal(() => standing);
    // Sizes change after the button was drawn; the player presses what they saw.
    standing = "SWEAR";
    overlay.querySelector<HTMLButtonElement>("[data-trade-send]")!.click();
    expect(sentAlliance(send)?.fealtyStanding).toBe("ALLIANCE");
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
