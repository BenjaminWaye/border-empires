import { afterEach, describe, expect, it, vi } from "vitest";

import { noteEnvoyAccepted, resetEnvoyAccepted } from "../client-ai-envoy/client-ai-envoy-accepted.js";
import type { Tile } from "../client-types.js";
import { handleDiplomacySocketMessage } from "./client-diplomacy-messages.js";
import { pendingActionMarkers, resetActionMarkers } from "../client-action-markers/client-action-markers.js";

// Regression (first-15 r2, pt-diplomat): a truce offer to a human closed the deal screen with no confirmation.
// TRUCE_REQUESTED only wrote to the Activity feed, which is admin-only; an AI answers at once, a human may
// not answer for hours. The server's acknowledgement now marks the map, like an agreed deal (PR #3069).
const markerText = (): string | undefined => { const m = pendingActionMarkers().at(-1); return m ? `${m.label}@${m.x},${m.y}` : undefined; };
const land = (x: number, y: number, ownerId: string, extra: Partial<Tile> = {}): [string, Tile] =>
  [`${x},${y}`, { x, y, terrain: "LAND", ownerId, ownershipState: "SETTLED", ...extra } as Tile];
const state = (tiles: Array<[string, Tile]>) => ({
  me: "me", notifiedIncomingDiplomacyRequestIds: new Set<string>(), notifiedDiplomacyIdsLoadedFor: "",
  allies: [], activeAllianceBreaks: [], recentAllianceBreaks: [], incomingAllianceRequests: [], outgoingAllianceRequests: [],
  activeTruces: [], truceBreaksThisSeason: [], incomingTruceRequests: [], outgoingTruceRequests: [],
  tiles: new Map(tiles), camX: 10, camY: 10
});
const deps = () => ({ pushFeed: vi.fn(), showCaptureAlert: vi.fn(), playerNameForOwner: () => undefined });
const truceSent = { type: "TRUCE_REQUESTED", targetName: "Priya Ledgerhold", request: { id: "t1", fromPlayerId: "me", toPlayerId: "priya", createdAt: 1, expiresAt: 2, durationHours: 24 } };

afterEach(() => { resetActionMarkers(); resetEnvoyAccepted(); });

describe("offer sent marker", () => {
  it("marks a sent truce offer on the other House's land", () => {
    handleDiplomacySocketMessage(state([land(12, 11, "priya"), land(10, 10, "me")]) as never, truceSent, deps());
    expect(markerText()).toBe("Truce offered@12,11");
  });

  it("marks it on your own land, naming the House, when none of theirs is known", () => {
    handleDiplomacySocketMessage(state([land(10, 10, "me", { capital: true })]) as never, truceSent, deps());
    expect(markerText()).toBe("Truce offered to Priya Ledgerhold@10,10");
  });

  // Regression (fast playtest run 3): accepting an envoy's truce said "Truce offered". It isn't "accepted" yet
  // either: the House can still refuse (PR 3415 review).
  it("says your answer was sent for an envoy's truce you took, on both sockets' copies", () => {
    noteEnvoyAccepted("truce", "priya");
    const s = state([land(10, 10, "me", { capital: true })]) as never;
    handleDiplomacySocketMessage(s, truceSent, deps());
    expect(markerText()).toBe("Truce answer sent to Priya Ledgerhold@10,10");
    // Regression (fast playtest run 11): the bulk socket's copy put "Truce offered" over it.
    handleDiplomacySocketMessage(s, truceSent, deps());
    expect(markerText()).toBe("Truce answer sent to Priya Ledgerhold@10,10");
    // A later offer of your own is an offer again.
    handleDiplomacySocketMessage(s, { ...truceSent, request: { ...truceSent.request, id: "t2" } }, deps());
    expect(markerText()).toBe("Truce offered to Priya Ledgerhold@10,10");
  });

  it("says your oath was sent for an envoy's fealty you took", () => {
    noteEnvoyAccepted("fealty", "iron");
    const s = state([land(10, 10, "me", { capital: true })]) as never;
    const sent = { type: "ALLIANCE_REQUESTED", targetName: "Iron Mark", request: { id: "a9", fromPlayerId: "me", toPlayerId: "iron", createdAt: 1, fealty: { liegePlayerId: "iron" } } };
    handleDiplomacySocketMessage(s, sent, deps());
    handleDiplomacySocketMessage(s, sent, deps());
    expect(markerText()).toBe("Oath sent to Iron Mark@10,10");
    handleDiplomacySocketMessage(s, { ...sent, request: { ...sent.request, id: "a10" } }, deps());
    expect(markerText()).toBe("Fealty offered to Iron Mark@10,10");
  });

  it("marks a sent alliance offer as its recorded standing", () => {
    const sent = { type: "ALLIANCE_REQUESTED", targetName: "Iron Mark", request: { id: "a1", fromPlayerId: "me", toPlayerId: "iron", createdAt: 1, fealty: { liegePlayerId: null } } };
    handleDiplomacySocketMessage(state([land(20, 20, "iron")]) as never, sent, deps());
    expect(markerText()).toBe("Oath offered@20,20");
  });
});
