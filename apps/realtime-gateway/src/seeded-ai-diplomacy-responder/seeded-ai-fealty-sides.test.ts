import { describe, expect, it } from "vitest";

import { createSeededAiDiplomacyResponder } from "./seeded-ai-diplomacy-responder.js";
import type { SocialAllianceRequest } from "../social-state/social-state.js";
import { AI_ID, HUMAN_ID, allianceRequest, makeDeps, quietContext, snapshotFor } from "./seeded-ai-diplomacy-responder-test-helpers.js";

// Owner, 2026-11-29: every alliance is fealty. The AI prices the side the offer names.
describe("createSeededAiDiplomacyResponder fealty sides", () => {
  const demand: SocialAllianceRequest = { ...allianceRequest, fealty: { liegePlayerId: HUMAN_ID } };
  const swear: SocialAllianceRequest = { ...allianceRequest, fealty: { liegePlayerId: AI_ID } };

  it("a much bigger AI refuses to swear fealty to a small House that demands it, though it would take that House's fealty", async () => {
    const ai = () => snapshotFor(AI_ID, { manpower: 800, manpowerCap: 1000, score: 100, leaderboardTiles: { [AI_ID]: 100, [HUMAN_ID]: 40 } });
    const human = () => snapshotFor(HUMAN_ID, { manpower: 800, manpowerCap: 1000, score: 200 });
    const refused = makeDeps(ai(), human(), quietContext({ goodwillCoin: 120 }));
    await createSeededAiDiplomacyResponder(refused.deps).maybeAutoRespondToSeededAiAlliance(demand);
    expect(refused.acceptAlliance).not.toHaveBeenCalled();
    expect(refused.rejectAlliance).toHaveBeenCalledWith(AI_ID, demand.id, expect.objectContaining({
      announcementByPlayerId: expect.objectContaining({ [HUMAN_ID]: expect.stringMatching(/^Alden Vale declined to swear fealty to you\. .*more than twice your size/) })
    }));
    const accepted = makeDeps(ai(), human(), quietContext({ goodwillCoin: 120 }));
    await createSeededAiDiplomacyResponder(accepted.deps).maybeAutoRespondToSeededAiAlliance(swear);
    expect(accepted.acceptAlliance).toHaveBeenCalledWith(AI_ID, swear.id, expect.objectContaining({ [HUMAN_ID]: expect.stringContaining("accepted your fealty") }));
  });

  it("a somewhat bigger AI asks tribute to swear fealty, and its counter keeps the side the offer named", async () => {
    const { deps, acceptAlliance, requestAlliance } = makeDeps(
      snapshotFor(AI_ID, { manpower: 800, manpowerCap: 1000, score: 100, leaderboardTiles: { [AI_ID]: 100, [HUMAN_ID]: 80 } }),
      snapshotFor(HUMAN_ID, { manpower: 800, manpowerCap: 1000, score: 200, gold: 5_000 }),
      // A realm far short of Diplomatic Dominance: no survival weighing.
      quietContext({ goodwillCoin: 120 }, { dominance: { landTileCount: 10_000, dominanceTilesOf: () => 100 } })
    );
    await createSeededAiDiplomacyResponder(deps).maybeAutoRespondToSeededAiAlliance(demand);
    expect(acceptAlliance).not.toHaveBeenCalled();
    // The AI, now the sender, swears fealty: the human stays liege.
    expect(requestAlliance).toHaveBeenCalledWith(AI_ID, "Human", expect.objectContaining({ fealtyStanding: "SWEAR", terms: { give: { gold: 0 }, ask: { gold: expect.any(Number) } } }));
    const asked = (requestAlliance.mock.calls[0]?.[2] as { terms: { ask: { gold: number } } }).terms.ask.gold;
    expect(asked).toBeGreaterThan(0);
  });
});
