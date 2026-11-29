import { describe, expect, it } from "vitest";

import { buildGatewaySocialState } from "../gateway-app/build-social-state-sink.js";
import { InMemoryGatewaySocialStore } from "../social-store/social-store.js";
import { recordTradeOfferInThread } from "./house-thread-offers.js";

// Offers between two Houses show inline in their thread, with their notes (owner decision, First-15 round 4).
const players = [
  { id: "p1", name: "Lena" },
  { id: "p2", name: "Linnea" },
  { id: "ai-1", name: "House Alden" },
  { id: "ai-2", name: "House Sigrid" }
];

const setup = () => {
  const store = new InMemoryGatewaySocialStore(() => 1_000);
  const social = buildGatewaySocialState(store, store.loadSnapshot(), players, () => 1_000);
  return { store, social };
};

describe("offers in house threads", () => {
  it("records a truce and an alliance offer once each, from the sender, with the note", () => {
    const { store, social } = setup();
    expect(social.requestTruce("p1", "Linnea", 12, { note: "Peace while we grow?" }).ok).toBe(true);
    expect(social.requestAlliance("p2", "Lena").ok).toBe(true);
    expect(store.houseThreads.list("p2", "p1")).toEqual([
      expect.objectContaining({ fromPlayerId: "p1", kind: "offer", offer: "truce", text: "Peace while we grow?" }),
      expect.objectContaining({ fromPlayerId: "p2", kind: "offer", offer: "alliance" })
    ]);
    expect(store.houseThreads.list("p2", "p1")[1]).not.toHaveProperty("text");
    // Offers are not unread messages: the badge counts messages only.
    expect(store.houseThreads.unreadCounts("p2").size).toBe(0);
  });

  it("records an AI's offer to a human but skips offers between two AI Houses", () => {
    const { store, social } = setup();
    expect(social.requestTruce("ai-1", "Lena", 12).ok).toBe(true);
    expect(social.requestTruce("ai-1", "House Sigrid", 12).ok).toBe(true);
    expect(store.houseThreads.list("p1", "ai-1")).toHaveLength(1);
    expect(store.houseThreads.list("ai-1", "ai-2")).toEqual([]);
  });

  it("records a resource trade offer with its note", () => {
    const { store } = setup();
    recordTradeOfferInThread(store.houseThreads, { fromPlayerId: "p2", toPlayerId: "p1", createdAt: 5, note: "Food for crystal?" } as Parameters<typeof recordTradeOfferInThread>[1]);
    expect(store.houseThreads.list("p1", "p2")).toEqual([expect.objectContaining({ fromPlayerId: "p2", at: 5, offer: "trade", text: "Food for crystal?" })]);
  });
});
