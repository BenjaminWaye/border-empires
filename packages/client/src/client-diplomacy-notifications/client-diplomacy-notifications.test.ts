import { describe, expect, it, vi } from "vitest";

import { allianceAnnouncementTitle, applyAllianceUpdateMessage, applyTruceUpdateMessage, endedTruces } from "./client-diplomacy-notifications.js";

const allianceState = () => ({
  allies: [] as string[],
  activeAllianceBreaks: [],
  recentAllianceBreaks: [],
  incomingAllianceRequests: [],
  outgoingAllianceRequests: []
});

describe("alliance announcements", () => {
  // Regression: every non-"now broken" alliance announcement used to be
  // titled "Oath break notice", including an AI's answer to an offer.
  it("titles fealty answers as sworn or refused, from a current or an older gateway", () => {
    expect(allianceAnnouncementTitle("Milo accepted your alliance. Milo fears your strength.")).toEqual({ title: "Fealty sworn", tone: "success" });
    expect(allianceAnnouncementTitle("Milo declined your alliance offer. Milo is wary of you.")).toEqual({ title: "Fealty refused", tone: "warn" });
    expect(allianceAnnouncementTitle("Milo swore fealty to you. Milo fears your strength.")).toEqual({ title: "Fealty sworn", tone: "success" });
    expect(allianceAnnouncementTitle("Milo declined to swear fealty to you.")).toEqual({ title: "Fealty refused", tone: "warn" });
    expect(allianceAnnouncementTitle("Milo withdrew the fealty offer.")).toEqual({ title: "Offer withdrawn", tone: "warn" });
  });

  it("keeps the existing break titles", () => {
    expect(allianceAnnouncementTitle("Your oath of fealty with Valka is now broken.").title).toBe("Oath broken");
    expect(allianceAnnouncementTitle("Valka started a 24h notice to break your oath of fealty.").title).toBe("Oath break notice");
  });

  it("applies the update and puts the announcement in the feed, not a popup", () => {
    const state = allianceState();
    const pushFeed = vi.fn();
    const showCaptureAlert = vi.fn();
    applyAllianceUpdateMessage(state, { allies: ["ai-1"], announcement: "Milo accepted your alliance. Milo fears your strength." }, { pushFeed, showCaptureAlert });

    expect(state.allies).toEqual(["ai-1"]);
    expect(pushFeed).toHaveBeenCalledWith("Milo accepted your alliance. Milo fears your strength.", "alliance", "success");
    expect(showCaptureAlert).not.toHaveBeenCalled();
  });
});

const truceState = (activeTruces: Array<{ otherPlayerId: string; otherPlayerName: string; startedAt: number; endsAt: number; createdByPlayerId: string }> = []) => ({
  activeTruces,
  truceBreaksThisSeason: [] as Array<{ targetPlayerId: string; targetPlayerName: string; brokenAt: number }>,
  incomingTruceRequests: [],
  outgoingTruceRequests: []
});

describe("truce announcements", () => {
  it("feeds accepted and declined answers without a popup", () => {
    const state = truceState();
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(state, { announcement: "Milo accepted your 12h truce. Milo fears your strength." }, deps);
    applyTruceUpdateMessage(state, { announcement: "Milo declined your 12h truce offer. Milo feels they're winning and wants to keep fighting." }, deps);

    expect(deps.pushFeed.mock.calls.map((call) => call[2])).toEqual(["success", "warn"]);
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
  });

  // Regression: every announcement that was neither "declined" nor "broke"
  // used to pop up titled "Truce accepted", the Court armistice included.
  it("never titles a Court armistice as an accepted truce", () => {
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(truceState(), { announcement: "Valka invoked a Court mandate: a binding 12h armistice with Milo." }, deps);

    expect(deps.pushFeed).toHaveBeenCalledWith("Valka invoked a Court mandate: a binding 12h armistice with Milo.", "alliance", "success");
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
  });

  it("pops up only for the player whose truce was broken", () => {
    const victim = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(truceState(), { announcement: "Valka broke the truce with Milo." }, victim);
    expect(victim.showCaptureAlert).toHaveBeenCalledWith("Truce broken", "Valka broke the truce with Milo.", "warn");

    // The breaker's own update carries their new break record.
    const breaker = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    const announcement = "Valka broke the truce with Milo early and is locked out of new truces for 24h.";
    applyTruceUpdateMessage(truceState(), { announcement, truceBreaksThisSeason: [{ targetPlayerId: "p2", targetPlayerName: "Milo", brokenAt: 5_000 }] }, breaker);
    expect(breaker.pushFeed).toHaveBeenCalledWith(announcement, "alliance", "warn");
    expect(breaker.showCaptureAlert).not.toHaveBeenCalled();
  });

  // Regression: the victim check read the announcement text, which carries
  // player-chosen names, so an empire called "Locked Out" silenced the alert.
  it("still alerts the victim when the breaker's name looks like the breaker's own copy", () => {
    const victim = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(truceState(), { announcement: "Locked Out broke the truce with Milo." }, victim);
    expect(victim.showCaptureAlert).toHaveBeenCalledWith("Truce broken", "Locked Out broke the truce with Milo.", "warn");
  });

  it("knows the breaker even when their capped break list keeps its length", () => {
    const old = Array.from({ length: 20 }, (_, index) => ({ targetPlayerId: `p${index}`, targetPlayerName: "X", brokenAt: index }));
    const state = { ...truceState(), truceBreaksThisSeason: old };
    const breaker = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(state, { announcement: "Valka broke the truce with Milo early and is locked out of new truces for 24h.", truceBreaksThisSeason: [...old.slice(1), { targetPlayerId: "p2", targetPlayerName: "Milo", brokenAt: 99 }] }, breaker);
    expect(breaker.showCaptureAlert).not.toHaveBeenCalled();
  });

  it("feeds a quiet line when a truce runs out, without a popup", () => {
    const tove = { otherPlayerId: "p2", otherPlayerName: "Tove", startedAt: 0, endsAt: 1, createdByPlayerId: "p2" };
    const milo = { otherPlayerId: "p3", otherPlayerName: "Milo", startedAt: 0, endsAt: 2, createdByPlayerId: "p3" };
    const state = truceState([tove, milo]);
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(state, { activeTruces: [milo] }, deps);

    expect(state.activeTruces).toEqual([milo]);
    expect(deps.pushFeed).toHaveBeenCalledWith("Your truce with Tove has ended.", "alliance", "info");
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
  });

  it("does not report an ending for an update that omits the truce list", () => {
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(truceState([{ otherPlayerId: "p2", otherPlayerName: "Tove", startedAt: 0, endsAt: 1, createdByPlayerId: "p2" }]), { incomingTruceRequests: [] }, deps);
    expect(deps.pushFeed).not.toHaveBeenCalled();
  });

  it("lists truces that left the active list", () => {
    const a = { otherPlayerId: "a", otherPlayerName: "A", startedAt: 0, endsAt: 1, createdByPlayerId: "a" };
    const b = { ...a, otherPlayerId: "b", otherPlayerName: "B" };
    expect(endedTruces([a, b], [b])).toEqual([a]);
    expect(endedTruces([a], [a])).toEqual([]);
  });
});

// Playtest 2026-11-12: a refused offer only reached the Activity feed, which a
// phone player never sees, so the sender learned of it from the re-offer cooldown.
describe("answers to your own offers", () => {
  const sentAlliance = { id: "a1", fromPlayerId: "me", toPlayerId: "ai-1", createdAt: 0 };
  const sentTruce = { id: "t1", fromPlayerId: "me", toPlayerId: "ai-1", createdAt: 0, expiresAt: 600_000, durationHours: 24 as const };

  it("pops up a decline of your alliance offer", () => {
    const state = { ...allianceState(), outgoingAllianceRequests: [sentAlliance] };
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    const announcement = "Astrid declined your alliance offer. Astrid wants about 16 coin more than you can offer.";
    applyAllianceUpdateMessage(state, { allies: [], outgoingAllianceRequests: [], announcement }, deps);
    expect(deps.showCaptureAlert).toHaveBeenCalledWith("Fealty refused", announcement, "warn");
    expect(state.outgoingAllianceRequests).toEqual([]);
  });

  it("pops up a decline of your truce offer", () => {
    const state = { ...truceState(), outgoingTruceRequests: [sentTruce] };
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(state, { outgoingTruceRequests: [], announcement: "Tom declined your 24h truce offer." }, deps);
    expect(deps.showCaptureAlert).toHaveBeenCalledWith("Truce declined", "Tom declined your 24h truce offer.", "warn");
  });

  it.each([
    ["withdrawn", [], "Milo couldn't complete the truce: the truce changed since this offer was made. Offer withdrawn."],
    ["still refunding", [sentTruce], "Milo couldn't complete the truce: the payment failed."]
  ])("pops up a yes that fell through (%s): the feed is admin-only", (_label, outgoingTruceRequests, announcement) => {
    const state = { ...truceState(), outgoingTruceRequests: [sentTruce] };
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyTruceUpdateMessage(state, { outgoingTruceRequests, announcement }, deps);
    expect(deps.pushFeed).toHaveBeenCalledWith(announcement, "alliance", "warn");
    expect(deps.showCaptureAlert).toHaveBeenCalledWith("Truce not agreed", announcement, "warn");
  });

  it("stays quiet when you withdraw your own offer (no announcement)", () => {
    const state = { ...allianceState(), outgoingAllianceRequests: [sentAlliance] };
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyAllianceUpdateMessage(state, { allies: [], outgoingAllianceRequests: [] }, deps);
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
  });

  it("does not pop up for an announcement about someone else's offer", () => {
    const state = { ...allianceState(), outgoingAllianceRequests: [sentAlliance] };
    const deps = { pushFeed: vi.fn(), showCaptureAlert: vi.fn() };
    applyAllianceUpdateMessage(state, { allies: [], outgoingAllianceRequests: [sentAlliance], announcement: "You declined Milo's alliance offer." }, deps);
    expect(deps.showCaptureAlert).not.toHaveBeenCalled();
  });
});
