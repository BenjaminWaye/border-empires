import { standingOathFor } from "./client-fealty-recorded.js";
import { describe, expect, it } from "vitest";

import {
  FEALTY_SIZE_RATIO,
  allianceActionLabel,
  allianceOfferedLine,
  allyStatusLabel,
  fealtyLookupFor,
  fealtyStanding,
  incomingAllianceHeadline
} from "./client-fealty.js";
import { allianceAnswerCounterpart, fealtyAnnouncement, fealtyAnswerTitle } from "./client-fealty-announcement.js";

const entry = (id: string, tiles: number) => ({ id, tiles });

describe("fealtyStanding (the deal screen's starting side for a new offer)", () => {
  it("swears to a House at least your size, demands fealty of a smaller one: never equals", () => {
    expect(FEALTY_SIZE_RATIO).toBe(2);
    expect(fealtyStanding(41, 82)).toBe("SWEAR");
    expect(fealtyStanding(41, 42)).toBe("SWEAR");
    expect(fealtyStanding(41, 41)).toBe("SWEAR");
    expect(fealtyStanding(42, 41)).toBe("DEMAND");
    expect(fealtyStanding(5, 0)).toBe("DEMAND");
    expect(fealtyStanding(0, 0)).toBe("SWEAR");
    expect(fealtyStanding(undefined, 500)).toBe("SWEAR");
    expect(fealtyStanding(500, undefined)).toBe("DEMAND");
  });
});

describe("fealtyLookupFor", () => {
  const state = {
    me: "me",
    leaderboard: { overall: [entry("ai-1", 900), entry("ai-2", 60), entry("ai-3", 10)], selfOverall: entry("me", 41) }
  };
  const lookup = fealtyLookupFor(state);

  it("compares your leaderboard tiles (selfOverall when you are off the top list) with theirs", () => {
    expect(lookup("ai-1")).toBe("SWEAR");
    expect(lookup("ai-2")).toBe("SWEAR");
    expect(lookup("ai-3")).toBe("DEMAND");
  });

  it("has no side with yourself or no id", () => {
    expect(lookup("me")).toBeUndefined();
    expect(lookup(undefined)).toBeUndefined();
  });
});

describe("fealty wording", () => {
  it("names the action by the side picked", () => {
    expect(allianceActionLabel("SWEAR")).toBe("Swear fealty");
    expect(allianceActionLabel("DEMAND")).toBe("Demand fealty");
  });

  it("words the recipient's offer from the sender's side", () => {
    // The sender demanded your fealty (you would be sworn, SWEAR), or swore its own (you would be liege, DEMAND).
    expect(incomingAllianceHeadline("DEMAND")).toBe("swears fealty");
    expect(incomingAllianceHeadline("SWEAR")).toBe("demands your fealty");
    expect(incomingAllianceHeadline(undefined)).toBe("offers an oath of fealty");
  });

  it("labels bound Houses and sent offers; a legacy bond with no liege yet reads as an oath, never as allies", () => {
    expect(allyStatusLabel("SWEAR")).toBe("Your liege");
    expect(allyStatusLabel("DEMAND")).toBe("Sworn to you");
    expect(allyStatusLabel(undefined)).toBe("Bound by oath");
    expect(allianceOfferedLine("SWEAR", "Ada")).toBe("Fealty offered to Ada.");
    expect(allianceOfferedLine("DEMAND", "Ada")).toBe("Fealty demanded of Ada.");
    expect(allianceOfferedLine(undefined, undefined)).toBe("Oath offered.");
    for (const label of [allyStatusLabel(undefined), allianceOfferedLine(undefined, "Ada"), incomingAllianceHeadline(undefined)]) {
      expect(label).not.toMatch(/allian|\bally\b|allies/i);
    }
  });
});

describe("fealtyAnnouncement", () => {
  it("rewords the gateway's human and AI answers, keeping an AI's reason", () => {
    expect(fealtyAnnouncement("Ada accepted your alliance offer.", "SWEAR")).toBe("Ada accepted your fealty.");
    expect(fealtyAnnouncement("Ada accepted your alliance. Ada trusts you.", "DEMAND")).toBe("Ada swore fealty to you. Ada trusts you.");
    expect(fealtyAnnouncement("Ada declined your alliance offer. Ada is wary of you.", "SWEAR")).toBe("Ada refused your fealty. Ada is wary of you.");
    expect(fealtyAnnouncement("Ada declined your alliance offer.", "DEMAND")).toBe("Ada refused to swear fealty.");
    expect(fealtyAnnouncement("You accepted Ada's alliance offer.", "SWEAR")).toBe("You swore fealty to Ada.");
    expect(fealtyAnnouncement("You accepted Ada's alliance offer.", "DEMAND")).toBe("You accepted Ada's fealty.");
    expect(fealtyAnnouncement("You declined Ada's alliance offer.", "SWEAR")).toBe("You refused to swear fealty to Ada.");
  });

  it("leaves a gateway's own fealty wording and unrelated text alone", () => {
    expect(fealtyAnnouncement("Ada swore fealty to you.", "DEMAND")).toBe("Ada swore fealty to you.");
    expect(fealtyAnnouncement("Ada started a 24h notice to break your oath of fealty.", "SWEAR")).toBe("Ada started a 24h notice to break your oath of fealty.");
  });

  it("titles answered offers", () => {
    expect(fealtyAnswerTitle(true, "SWEAR")).toBe("Fealty sworn");
    expect(fealtyAnswerTitle(true, "DEMAND")).toBe("Fealty sworn to you");
    expect(fealtyAnswerTitle(false, "DEMAND")).toBe("Fealty refused");
    expect(fealtyAnswerTitle(true, undefined)).toBe("Oath sworn");
  });
});

describe("allianceAnswerCounterpart", () => {
  const request = (id: string, fromPlayerId: string, toPlayerId: string) => ({ id, fromPlayerId, toPlayerId });

  it("finds the House whose pending offer was answered", () => {
    const before = { allies: [], incomingAllianceRequests: [request("in", "ai-2", "me")], outgoingAllianceRequests: [request("out", "me", "ai-1")] };
    expect(allianceAnswerCounterpart(before, { outgoingAllianceRequests: [], incomingAllianceRequests: before.incomingAllianceRequests })).toBe("ai-1");
    expect(allianceAnswerCounterpart(before, { outgoingAllianceRequests: before.outgoingAllianceRequests, incomingAllianceRequests: [] })).toBe("ai-2");
  });

  it("falls back to a new ally, else nothing", () => {
    const before = { allies: ["ai-1"], incomingAllianceRequests: [], outgoingAllianceRequests: [] };
    expect(allianceAnswerCounterpart(before, { allies: ["ai-1", "ai-3"] })).toBe("ai-3");
    expect(allianceAnswerCounterpart(before, {})).toBeUndefined();
  });
});

describe("standing oath", () => {
  it("counts a recorded bond, never an offer still waiting for an answer", () => {
    const fealty = { liegePlayerId: "me" };
    const oath = standingOathFor({
      me: "me", allies: ["vassal"], allianceFealty: { vassal: fealty } as never,
      incomingAllianceRequests: [{ fromPlayerId: "asker", toPlayerId: "me", fealty }] as never, outgoingAllianceRequests: []
    });
    expect(oath("vassal")).toBe("DEMAND");
    expect(oath("asker")).toBeUndefined();
  });
});
