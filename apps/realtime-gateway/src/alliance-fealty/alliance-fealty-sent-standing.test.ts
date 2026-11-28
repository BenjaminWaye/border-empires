// First-15 round 2 (pt-diplomat): the deal screen's button read "Alliance" for
// House Umberly, but the gateway re-measured sizes from its own leaderboard and
// recorded fealty, so the answer read "Fealty refused" and the Chronicle "You
// offered House Umberly your fealty". The offer now carries the standing its
// button showed, and the gateway records exactly that.
import { ClientMessageSchema } from "@border-empires/shared";
import { describe, expect, it } from "vitest";

import { offerOptionsFor } from "../diplomacy-offer-options/diplomacy-offer-options.js";
import { createSocialState } from "../social-state/social-state.js";

const players = [{ id: "small", name: "Small" }, { id: "umberly", name: "House Umberly" }];

const sentWith = (fealtyStanding: "SWEAR" | "DEMAND" | "ALLIANCE" | undefined) => {
  const social = createSocialState({ now: () => 1_000, players });
  // The gateway's own board says Umberly is clearly larger.
  social.setFealtyLookup(() => ({ liegePlayerId: "umberly" }));
  const message = ClientMessageSchema.parse({ type: "ALLIANCE_REQUEST", targetPlayerName: "House Umberly", targetPlayerId: "umberly", ...(fealtyStanding ? { fealtyStanding } : {}) });
  if (message.type !== "ALLIANCE_REQUEST") throw new Error("parsed as another message");
  expect(social.requestAlliance("small", message.targetPlayerName, offerOptionsFor(message)).ok).toBe(true);
  return social;
};

describe("an alliance offer records the standing its button showed", () => {
  it("records an offer sent as \"Alliance\" as equals, whatever the gateway's board says", () => {
    const social = sentWith("ALLIANCE");
    expect(social.snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: null });
    const offered = social.diplomacyActivityCards("small", 0, 1_000).find((card) => card.event === "ALLIANCE_OFFERED");
    expect(offered?.fealty).toEqual({ liegePlayerId: null });
  });

  it("names the target liege for \"Swear fealty\" and the sender for \"Demand fealty\"", () => {
    expect(sentWith("SWEAR").snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "umberly" });
    expect(sentWith("DEMAND").snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "small" });
  });

  it("measures an offer from an older client, which sends no standing, from the board", () => {
    expect(sentWith(undefined).snapshotForPlayer("small").outgoingAllianceRequests[0]?.fealty).toEqual({ liegePlayerId: "umberly" });
  });

  it("refuses a standing that isn't one of the three", () => {
    expect(ClientMessageSchema.safeParse({ type: "ALLIANCE_REQUEST", targetPlayerName: "House Umberly", fealtyStanding: "VASSAL" }).success).toBe(false);
  });
});
