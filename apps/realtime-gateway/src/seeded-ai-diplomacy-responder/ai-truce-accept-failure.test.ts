// Run 7 playtest (PR 9): offers an AI said yes to vanished from Sent with no
// outcome when the accept failed. The sender now hears why.
import { describe, expect, it, vi } from "vitest";

import { aiTruceAcceptFailureNotice } from "./ai-truce-accept-failure.js";
import { createSeededAiDiplomacyResponder } from "./seeded-ai-diplomacy-responder.js";
import { AI_ID, HUMAN_ID, baseRequest, makeDeps, snapshotFor, touchingTiles } from "./seeded-ai-diplomacy-responder-test-helpers.js";

const spentAi = () => snapshotFor(AI_ID, { manpower: 150, manpowerCap: 1000, score: 100, tiles: touchingTiles });

const syncWithOutgoing = (outgoing: Array<{ id: string }>) => () => ({
  payloadsByPlayerId: new Map<string, unknown[]>([
    [HUMAN_ID, [{ type: "ALLIANCE_UPDATE" }, { type: "TRUCE_UPDATE", outgoingTruceRequests: outgoing }]],
    [AI_ID, [{ type: "ALLIANCE_UPDATE" }, { type: "TRUCE_UPDATE", outgoingTruceRequests: [] }]]
  ])
});

const truceAnnouncements = (fanout: ReturnType<typeof vi.fn>, playerId: string): unknown[] =>
  fanout.mock.calls.flatMap(([payloads]) => ((payloads as Map<string, unknown[]>).get(playerId) ?? []))
    .filter((payload) => (payload as { type?: string }).type === "TRUCE_UPDATE")
    .map((payload) => (payload as { announcement?: unknown }).announcement);

describe("an AI's failed truce accept", () => {
  it("tells the sender the AI couldn't complete the truce when the offer was dropped", async () => {
    const { deps, acceptTruce } = makeDeps(spentAi());
    acceptTruce.mockResolvedValue({ ok: false, code: "TRUCE_LOCKED_OUT", message: "one player broke a truce recently and is locked out" });
    const fanoutPlayerPayloads = vi.fn();
    const events: Array<{ event: string; payload?: Record<string, unknown> }> = [];

    await createSeededAiDiplomacyResponder({
      ...deps, syncPlayers: syncWithOutgoing([]), fanoutPlayerPayloads, recordGatewayEvent: (_level, event, payload) => { events.push({ event, ...(payload ? { payload } : {}) }); }
    }).maybeAutoRespondToSeededAiTruce(baseRequest);

    expect(truceAnnouncements(fanoutPlayerPayloads, HUMAN_ID)).toEqual(["Alden Vale couldn't complete the truce: one player broke a truce recently and is locked out. Offer withdrawn."]);
    expect(truceAnnouncements(fanoutPlayerPayloads, AI_ID)).toEqual([undefined]);
    expect(events.find((entry) => entry.event === "gateway_ai_diplomacy_response_failed")?.payload).toMatchObject({ outcome: "accept", notified: true });
  });

  it("names the refund when a failed payment's decline is refused because the offer is still refunding", async () => {
    const { deps, acceptTruce, rejectTruce } = makeDeps(spentAi());
    acceptTruce.mockResolvedValue({ ok: false, code: "DIPLOMACY_SETTLEMENT_FAILED", message: "This treaty could not be recorded; its payment is being returned." });
    rejectTruce.mockReturnValue({ ok: false, code: "OFFER_SETTLING", message: "That offer is being settled right now." });
    const fanoutPlayerPayloads = vi.fn();

    await createSeededAiDiplomacyResponder({ ...deps, syncPlayers: syncWithOutgoing([{ id: baseRequest.id }]), fanoutPlayerPayloads })
      .maybeAutoRespondToSeededAiTruce(baseRequest);

    expect(truceAnnouncements(fanoutPlayerPayloads, HUMAN_ID)).toEqual([
      "Alden Vale couldn't complete the truce: This treaty could not be recorded; its payment is being returned."
    ]);
  });

  it.each([
    ["the sender withdrew it while the AI was deciding", "TRUCE_REQUEST_INVALID", baseRequest],
    ["another answer is still paying it out", "OFFER_SETTLING", baseRequest],
    ["it retries a refund the sender already heard about", "DIPLOMACY_SETTLEMENT_FAILED", { ...baseRequest, settlementPhase: "refunding" as const }]
  ])("says nothing when %s", async (_why, code, request) => {
    const { deps, acceptTruce, rejectTruce } = makeDeps(spentAi());
    acceptTruce.mockResolvedValue({ ok: false, code, message: "no" });
    rejectTruce.mockReturnValue({ ok: false, code: "OFFER_SETTLING", message: "That offer is being settled right now." });
    const fanoutPlayerPayloads = vi.fn();

    await createSeededAiDiplomacyResponder({ ...deps, syncPlayers: syncWithOutgoing([]), fanoutPlayerPayloads }).maybeAutoRespondToSeededAiTruce(request);

    expect(fanoutPlayerPayloads).toHaveBeenCalledTimes(1);
    expect(truceAnnouncements(fanoutPlayerPayloads, HUMAN_ID)).toEqual([undefined]);
  });

  it("answers an offer once when the send handler and the proactive tick both pick it up", async () => {
    const { deps, acceptTruce } = makeDeps(spentAi());
    const recordGatewayEvent = vi.fn();
    const responder = createSeededAiDiplomacyResponder({ ...deps, recordGatewayEvent });
    await Promise.all([responder.maybeAutoRespondToSeededAiTruce(baseRequest), responder.maybeAutoRespondToSeededAiTruce(baseRequest)]);
    expect(acceptTruce).toHaveBeenCalledTimes(1);
    expect(recordGatewayEvent).toHaveBeenCalledWith("info", "gateway_ai_truce_answer_already_running", expect.objectContaining({ requestId: baseRequest.id }));
    // Released once answered: a later offer or retry is not locked out.
    await responder.maybeAutoRespondToSeededAiTruce(baseRequest);
    expect(acceptTruce).toHaveBeenCalledTimes(2);
  });

  it("keeps the notice terse and well punctuated", () => {
    expect(aiTruceAcceptFailureNotice("Milo", "request invalid or expired.", true)).toBe("Milo couldn't complete the truce: request invalid or expired. Offer withdrawn.");
    expect(aiTruceAcceptFailureNotice("Milo", "  ", false)).toBe("Milo couldn't complete the truce: unknown reason.");
  });
});
