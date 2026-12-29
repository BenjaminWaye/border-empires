import { afterEach, describe, expect, it, vi } from "vitest";

import { noteEnvoyTruceAccepted } from "../client-ai-envoy/client-ai-envoy-accepted.js";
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

afterEach(() => resetActionMarkers());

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
  it("says your answer was sent, once, for an envoy's truce you took", () => {
    noteEnvoyTruceAccepted("priya");
    const s = state([land(10, 10, "me", { capital: true })]) as never;
    handleDiplomacySocketMessage(s, truceSent, deps());
    expect(markerText()).toBe("Truce answer sent to Priya Ledgerhold@10,10");
    handleDiplomacySocketMessage(s, truceSent, deps());
    expect(markerText()).toBe("Truce offered to Priya Ledgerhold@10,10");
  });

  it("marks a sent alliance offer as its recorded standing", () => {
    const sent = { type: "ALLIANCE_REQUESTED", targetName: "Iron Mark", request: { id: "a1", fromPlayerId: "me", toPlayerId: "iron", createdAt: 1, fealty: { liegePlayerId: null } } };
    handleDiplomacySocketMessage(state([land(20, 20, "iron")]) as never, sent, deps());
    expect(markerText()).toBe("Oath offered@20,20");
  });
});
