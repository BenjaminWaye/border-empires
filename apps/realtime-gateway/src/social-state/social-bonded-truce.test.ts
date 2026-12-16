import { describe, expect, it, vi } from "vitest";

import { createSocialState, type SocialStateSink } from "./social-state.js";

// Player report 2026-12-09: House Tinmarch, sworn to the player for 7 days,
// sent a truce offer every day; accepting it worked, and "Truces ending" then
// listed the vassal with an Extend button.
const HOUR = 3_600_000;
const players = [{ id: "player-1", name: "Nauticus" }, { id: "ai-7", name: "House Tinmarch" }];
const sworn = { players: [{ id: "player-1", name: "Nauticus", allies: ["ai-7"] }, { id: "ai-7", name: "House Tinmarch", allies: ["player-1"] }],
  allianceRecords: [{ playerAId: "ai-7", playerBId: "player-1", fealty: { liegePlayerId: "player-1" } }] };

describe("truces between Houses bound by fealty", () => {
  it("refuses a truce offer from a sworn vassal, and from the liege", () => {
    const social = createSocialState({ now: () => 10 * HOUR, players, initial: sworn });
    expect(social.requestTruce("ai-7", "Nauticus", 12)).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_BONDED" }));
    expect(social.requestTruce("player-1", "House Tinmarch", 24)).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_BONDED" }));
    expect(social.snapshotForPlayer("player-1").incomingTruceRequests).toEqual([]);
  });

  it("drops a saved offer from a vassal, so accepting it fails", () => {
    const deleteTruceRequest = vi.fn();
    const sink = { deleteTruceRequest, removeActiveTruce: vi.fn(), pruneExpired: vi.fn(), saveDiplomacyHistory: vi.fn() } as unknown as SocialStateSink;
    const offer = { id: "offer-1", fromPlayerId: "ai-7", toPlayerId: "player-1", createdAt: 9 * HOUR, expiresAt: 21 * HOUR, durationHours: 12 as const };
    const social = createSocialState({ now: () => 10 * HOUR, players, sink, initial: { ...sworn, truceRequests: [offer] } });
    expect(social.snapshotForPlayer("player-1").incomingTruceRequests).toEqual([]);
    expect(social.acceptTruce("player-1", "offer-1")).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_REQUEST_INVALID" }));
    expect(deleteTruceRequest).toHaveBeenCalledWith("offer-1");
    expect(social.activeTrucePairs()).toEqual([]);
  });

  it("ends a running truce with a sworn House, for the simulation too", () => {
    const removeActiveTruce = vi.fn();
    const sink = { deleteTruceRequest: vi.fn(), removeActiveTruce, pruneExpired: vi.fn(), saveDiplomacyHistory: vi.fn() } as unknown as SocialStateSink;
    const truce = { playerAId: "ai-7", playerBId: "player-1", startedAt: 9 * HOUR, endsAt: 21 * HOUR, createdByPlayerId: "ai-7" };
    const social = createSocialState({ now: () => 10 * HOUR, players, sink, initial: { ...sworn, activeTruces: [truce] } });
    expect(social.snapshotForPlayer("player-1").activeTruces).toEqual([]);
    expect(social.activeTrucePairs()).toEqual([]);
    expect(removeActiveTruce).toHaveBeenCalledWith("ai-7", "player-1");
  });

  it("ends the truce and drops pending truce offers when fealty is sworn", () => {
    const social = createSocialState({ now: () => 10 * HOUR, players });
    expect(social.requestTruce("player-1", "House Tinmarch", 12).ok).toBe(true);
    const truceId = social.snapshotForPlayer("ai-7").incomingTruceRequests[0]!.id;
    expect(social.acceptTruce("ai-7", truceId).ok).toBe(true);
    expect(social.requestTruce("ai-7", "Nauticus", 12).ok).toBe(true);
    expect(social.requestAlliance("ai-7", "Nauticus", { fealtyStanding: "SWEAR" }).ok).toBe(true);
    const oathId = social.snapshotForPlayer("player-1").incomingAllianceRequests[0]!.id;
    expect(social.acceptAlliance("player-1", oathId).ok).toBe(true);
    const snapshot = social.snapshotForPlayer("player-1");
    expect(snapshot.allies).toEqual(["ai-7"]);
    expect(snapshot.activeTruces).toEqual([]);
    expect(snapshot.incomingTruceRequests).toEqual([]);
    expect(snapshot.outgoingTruceRequests).toEqual([]);
  });

  it("refuses a Court armistice on a sworn House without spending the mandate", () => {
    const social = createSocialState({ now: () => 10 * HOUR, players, initial: sworn });
    expect(social.forceTruce("player-1", "ai-7")).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_BONDED" }));
    expect(social.snapshotForPlayer("player-1").forcedTruceCooldownUntil ?? 0).toBe(0);
    expect(social.activeTrucePairs()).toEqual([]);
  });

  it("refuses a truce offer paid for before fealty was sworn, so its payment is refunded", () => {
    const social = createSocialState({ now: () => 10 * HOUR, players });
    expect(social.requestTruce("ai-7", "Nauticus", 12).ok).toBe(true);
    const truceId = social.snapshotForPlayer("player-1").incomingTruceRequests[0]!.id;
    expect(social.beginSettlement("truce", "player-1", truceId).ok).toBe(true);
    expect(social.requestAlliance("ai-7", "Nauticus", { fealtyStanding: "SWEAR" }).ok).toBe(true);
    const oathId = social.snapshotForPlayer("player-1").incomingAllianceRequests[0]!.id;
    expect(social.acceptAlliance("player-1", oathId).ok).toBe(true);
    expect(social.acceptTruce("player-1", truceId)).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_BONDED" }));
    expect(social.activeTrucePairs()).toEqual([]);
  });

  it("treats a bond recorded on one side only as a bond", () => {
    const oneSided = { ...sworn, players: [{ id: "player-1", name: "Nauticus", allies: [] }, { id: "ai-7", name: "House Tinmarch", allies: ["player-1"] }] };
    const social = createSocialState({ now: () => 10 * HOUR, players, initial: oneSided });
    expect(social.requestTruce("player-1", "House Tinmarch", 12)).toEqual(expect.objectContaining({ ok: false, code: "TRUCE_BONDED" }));
  });
});
