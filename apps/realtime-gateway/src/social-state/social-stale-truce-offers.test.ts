// Run 7 playtest (PR 9): stale truce offers jammed a pair. An extension outlived
// its truce ("waiting 167h"), and an offer stuck refunding or stale blocked a
// fresh one with "a truce offer is already pending".
import { describe, expect, it, vi } from "vitest";

import { buildGatewaySocialState } from "../gateway-app/build-social-state-sink.js";
import { createDiplomacyOfferAcceptance } from "../diplomacy-settlement/diplomacy-offer-acceptance.js";
import type { DiplomacySettlementInput, DiplomacySettlementResult } from "../diplomacy-settlement/diplomacy-settlement.js";
import { InMemoryGatewaySocialStore } from "../social-store/social-store.js";

const HOUR = 3_600_000;
const players = [{ id: "a", name: "Alden" }, { id: "b", name: "Brisa" }];

const setup = (store = new InMemoryGatewaySocialStore()) => {
  const clock = { now: 1_000 };
  const events: Array<{ event: string; payload: Record<string, unknown> }> = [];
  const social = buildGatewaySocialState(store, store.loadSnapshot(), players, () => clock.now, (_level, event, payload) => events.push({ event, payload }));
  return { store, clock, social, events };
};

const announcementFor = (payloads: Map<string, unknown[]> | undefined, playerId: string): unknown =>
  (payloads?.get(playerId)?.find((payload) => (payload as { type?: string }).type === "TRUCE_UPDATE") as { announcement?: unknown } | undefined)?.announcement;

/** A agrees a 12h truce with B, then B offers a 24h extension. Returns the extension's id. */
const truceWithPendingExtension = (social: ReturnType<typeof setup>["social"], terms?: { give: { gold: number }; ask: { gold: number } }): string => {
  expect(social.requestTruce("a", "Brisa", 12).ok).toBe(true);
  expect(social.acceptTruce("b", social.snapshotForPlayer("b").incomingTruceRequests[0]!.id).ok).toBe(true);
  expect(social.requestTruce("b", "Alden", 24, terms ? { terms } : undefined).ok).toBe(true);
  const extension = social.snapshotForPlayer("a").incomingTruceRequests[0]!;
  expect(extension.extendsTruce).toBe(true);
  return extension.id;
};

describe("stale truce offers", () => {
  it("withdraws an unanswered extension when its truce ends, tells the sender, and frees the pair for a new offer", () => {
    const { store, clock, social, events } = setup();
    const extensionId = truceWithPendingExtension(social);
    clock.now += 12 * HOUR;

    expect(social.snapshotForPlayer("b").outgoingTruceRequests).toEqual([]);
    expect(store.loadSnapshot().truceRequests.map((request) => request.id)).not.toContain(extensionId);
    const sync = social.takeStaleOfferSync();
    expect(announcementFor(sync?.payloadsByPlayerId, "b")).toBe("Your truce with Alden ended; your extension offer was withdrawn.");
    expect(announcementFor(sync?.payloadsByPlayerId, "a")).toBeUndefined();
    expect(events).toEqual([{ event: "gateway_stale_truce_offer_dropped", payload: { requestId: extensionId, fromPlayerId: "b", toPlayerId: "a", extendsTruce: true } }]);
    // No lapse cooldown: the sender may offer a new truce straight away.
    const fresh = social.requestTruce("b", "Alden", 12);
    expect(fresh.ok).toBe(true);
    expect(social.snapshotForPlayer("a").incomingTruceRequests[0]?.extendsTruce).toBeUndefined();
  });

  it("withdraws an extension once the truce is broken", () => {
    const { social } = setup();
    truceWithPendingExtension(social);
    expect(social.breakTruce("a", "b").ok).toBe(true);
    expect(social.snapshotForPlayer("b").outgoingTruceRequests).toEqual([]);
  });

  it("drops a stored extension whose truce ended while the gateway was down", () => {
    const first = setup();
    const extensionId = truceWithPendingExtension(first.social);
    const store = first.store;
    const restarted = buildGatewaySocialState(store, store.loadSnapshot(), players, () => first.clock.now + 13 * HOUR);

    expect(restarted.snapshotForPlayer("b").outgoingTruceRequests).toEqual([]);
    expect(store.loadSnapshot().truceRequests.map((request) => request.id)).not.toContain(extensionId);
    expect(announcementFor(restarted.takeStaleOfferSync()?.payloadsByPlayerId, "b")).toContain("extension offer was withdrawn");
  });

  it("lets a new offer through while an older one between the pair is stuck refunding", () => {
    const store = new InMemoryGatewaySocialStore();
    store.saveTruceRequest({ id: "stuck", fromPlayerId: "a", toPlayerId: "b", durationHours: 12, createdAt: 0, expiresAt: 7 * 24 * HOUR, terms: { give: { gold: 5 }, ask: { gold: 0 } }, settlementPhase: "refunding" });
    const { social } = setup(store);

    expect(social.requestTruce("a", "Brisa", 12).ok).toBe(true);
    // The stuck offer stays until its refund lands; it is never dropped by the sweep.
    expect(social.snapshotForPlayer("a").outgoingTruceRequests.map((request) => request.id)).toContain("stuck");
    expect(social.snapshotForPlayer("a").outgoingTruceRequests).toHaveLength(2);
  });

  it("refuses a second offer while the first is still being paid, since it may yet succeed", () => {
    const store = new InMemoryGatewaySocialStore();
    store.saveTruceRequest({ id: "paying", fromPlayerId: "a", toPlayerId: "b", durationHours: 12, createdAt: 0, expiresAt: 7 * 24 * HOUR, terms: { give: { gold: 5 }, ask: { gold: 0 } }, settlementPhase: "paying" });
    const { social } = setup(store);
    expect(social.requestTruce("a", "Brisa", 12)).toMatchObject({ ok: false, code: "TRUCE_REQUEST_PENDING" });
  });

  it("tells a sender about every offer withdrawn since the last flush", () => {
    const store = new InMemoryGatewaySocialStore();
    const three = [...players, { id: "c", name: "Corin" }];
    for (const [id, toPlayerId, toName] of [["x1", "b", "Brisa"], ["x2", "c", "Corin"]] as const) {
      store.saveTruceRequest({ id, fromPlayerId: "a", toPlayerId, toName, durationHours: 12, createdAt: 0, expiresAt: 7 * 24 * HOUR, extendsTruce: true });
    }
    const social = buildGatewaySocialState(store, store.loadSnapshot(), three, () => 1_000);
    const line = announcementFor(social.takeStaleOfferSync()?.payloadsByPlayerId, "a");
    expect(line).toContain("Your truce with Brisa ended");
    expect(line).toContain("Your truce with Corin ended");
  });

  it("still refuses a second offer while a plain one is pending", () => {
    const { social } = setup();
    expect(social.requestTruce("a", "Brisa", 12).ok).toBe(true);
    expect(social.requestTruce("b", "Alden", 12)).toMatchObject({ ok: false, code: "TRUCE_REQUEST_PENDING" });
  });

  it("refuses a paid extension whose truce ended before anything is paid, and withdraws it", async () => {
    const { store, clock, social } = setup();
    const extensionId = truceWithPendingExtension(social, { give: { gold: 40 }, ask: { gold: 0 } });
    clock.now += 12 * HOUR;
    const settle = vi.fn(async (input: DiplomacySettlementInput): Promise<DiplomacySettlementResult> => ({ ok: true, settlementId: input.commandId }));
    const accept = createDiplomacyOfferAcceptance({ socialState: social, settlement: { settle }, recordGatewayEvent: () => undefined });

    expect(await accept.acceptTruce("a", extensionId)).toMatchObject({ ok: false, code: "TRUCE_REQUEST_INVALID" });
    expect(settle).not.toHaveBeenCalled();
    expect(store.loadSnapshot().truceRequests).toEqual([]);
    expect(social.snapshotForPlayer("a").activeTruces).toEqual([]);
    expect(announcementFor(social.takeStaleOfferSync()?.payloadsByPlayerId, "b")).toContain("extension offer was withdrawn");
  });

  it("leaves a stale offer that is mid-refund to its settlement", () => {
    const store = new InMemoryGatewaySocialStore();
    store.saveTruceRequest({ id: "refunding", fromPlayerId: "a", toPlayerId: "b", durationHours: 12, createdAt: 0, expiresAt: 7 * 24 * HOUR, extendsTruce: true, terms: { give: { gold: 5 }, ask: { gold: 0 } }, settlementPhase: "refunding" });
    const { social } = setup(store);
    expect(social.snapshotForPlayer("a").outgoingTruceRequests.map((request) => request.id)).toEqual(["refunding"]);
    expect(store.loadSnapshot().truceRequests.map((request) => request.id)).toEqual(["refunding"]);
  });
});
