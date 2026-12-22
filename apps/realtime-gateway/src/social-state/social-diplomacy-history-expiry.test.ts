import { describe, expect, it } from "vitest";

import { createSocialState } from "./social-state.js";

// Run 7 PR 11: a truce offer that ran out overnight left no record, so the
// player came back to nothing saying it had gone. Truce ends already logged.
const HOUR = 3_600_000;
const players = [
  { id: "player-1", name: "Lena" },
  { id: "player-2", name: "Linnea" }
];

const setup = () => {
  const clock = { now: 1_000_000 };
  const social = createSocialState({ now: () => clock.now, players });
  const events = (playerId: string) => social.diplomacyActivityCards(playerId, 0, clock.now).map((card) => ({ event: card.event, by: card.byPlayerId, hours: card.durationHours, at: card.occurredAt }));
  return { social, clock, events };
};

describe("Chronicle rows for diplomacy that lapsed while away", () => {
  it("logs an unanswered truce offer that ran out for both sides, at its expiry time", () => {
    const { social, clock, events } = setup();
    expect(social.requestTruce("player-1", "Linnea", 12).ok).toBe(true);
    const expiresAt = social.snapshotForPlayer("player-2").incomingTruceRequests[0]!.expiresAt;
    clock.now = expiresAt + 6 * HOUR;
    for (const playerId of ["player-1", "player-2"]) {
      expect(events(playerId)).toContainEqual({ event: "TRUCE_OFFER_EXPIRED", by: "player-1", hours: 12, at: expiresAt });
    }
  });

  it("logs no expiry for an offer that was answered", () => {
    const { social, clock, events } = setup();
    expect(social.requestTruce("player-1", "Linnea", 12).ok).toBe(true);
    expect(social.rejectTruce("player-2", social.snapshotForPlayer("player-2").incomingTruceRequests[0]!.id).ok).toBe(true);
    clock.now += 12 * HOUR + HOUR;
    expect(events("player-1").map((row) => row.event)).not.toContain("TRUCE_OFFER_EXPIRED");
  });

  it("logs a truce that ran out for both sides, at its end time", () => {
    const { social, clock, events } = setup();
    expect(social.requestTruce("player-1", "Linnea", 12).ok).toBe(true);
    expect(social.acceptTruce("player-2", social.snapshotForPlayer("player-2").incomingTruceRequests[0]!.id).ok).toBe(true);
    const endsAt = social.activeTruces()[0]!.endsAt;
    clock.now = endsAt + 3 * HOUR;
    for (const playerId of ["player-1", "player-2"]) {
      expect(events(playerId)).toContainEqual(expect.objectContaining({ event: "TRUCE_ENDED", at: endsAt }));
    }
  });
});
