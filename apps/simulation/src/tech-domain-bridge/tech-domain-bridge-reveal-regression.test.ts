import { describe, expect, it } from "vitest";
import { buildPlayer } from "../runtime/runtime.test-helpers.js";
import { buildDomainUpdatePayload, buildTechUpdatePayload } from "./tech-domain-bridge.js";

// Regression: both payloads carried revealCapacity 0 and no targets, so after any commission the client showed
// "Reveal capacity full" and forgot the empire it was revealing. REVEAL_EMPIRE_UPDATE is the only source of either.
describe("progression updates and Reveal Empire", () => {
  it("leave the client's reveal state alone", () => {
    const player = buildPlayer("player-1", { techIds: new Set(["crystal-lattices", "beacon-towers"]) });
    for (const payload of [buildTechUpdatePayload(player, []), buildDomainUpdatePayload(player, [])]) {
      expect(payload).not.toHaveProperty("revealCapacity");
      expect(payload).not.toHaveProperty("activeRevealTargets");
    }
  });
});
