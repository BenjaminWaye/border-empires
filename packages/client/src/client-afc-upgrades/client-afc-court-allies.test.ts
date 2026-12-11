import { describe, expect, it } from "vitest";

import { explainActionFailureFromServer } from "../client-player-actions.js";
import { renderAfcActions } from "./client-afc-actions.js";

// A Court armistice on a sworn House used to spend the 48h mandate on a truce the
// gateway dropped at once (fealty already keeps the peace).
describe("Court armistice targets", () => {
  it("leaves out Houses bound to you by fealty", () => {
    const html = renderAfcActions({
      me: "player-1", gold: 0, domainIds: ["afc-chancery-4"], allies: ["ai-7"],
      playerNames: new Map([["player-1", "Nauticus"], ["ai-7", "House Tinmarch"], ["ai-9", "House Brass"]])
    });
    expect(html).toContain("House Brass");
    expect(html).not.toContain("House Tinmarch");
  });

  it("words the fealty refusal for players", () => {
    expect(explainActionFailureFromServer("TRUCE_BONDED", "")).toBe("You are bound by fealty with that House; no truce is needed.");
  });
});
