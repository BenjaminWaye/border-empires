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
    acceptTruce.mockResolvedValue({ ok: false, code: "TRUCE_REQUEST_INVALID", message: "the truce changed since this offer was made" });
    const fanoutPlayerPayloads = vi.fn();
    const events: Array<{ event: string; payload?: Record<string, unknown> }> = [];

    await createSeededAiDiplomacyResponder({
      ...deps, syncPlayers: syncWithOutgoing([]), fanoutPlayerPayloads, recordGatewayEvent: (_level, event, payload) => { events.push({ event, ...(payload ? { payload } : {}) }); }
    }).maybeAutoRespondToSeededAiTruce(baseRequest);

    expect(truceAnnouncements(fanoutPlayerPayloads, HUMAN_ID)).toEqual(["Alden Vale couldn't complete the truce: the truce changed since this offer was made. Offer withdrawn."]);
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

  it("keeps the notice terse and well punctuated", () => {
    expect(aiTruceAcceptFailureNotice("Milo", "request invalid or expired.", true)).toBe("Milo couldn't complete the truce: request invalid or expired. Offer withdrawn.");
    expect(aiTruceAcceptFailureNotice("Milo", "  ", false)).toBe("Milo couldn't complete the truce: unknown reason.");
  });
});
