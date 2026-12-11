import { describe, expect, it } from "vitest";

import { nextSupplyAgreementEnd } from "./resource-supply-capacity.js";

describe("nextSupplyAgreementEnd", () => {
  const now = 1_000;
  it("is the soonest future end among the player's own agreements", () => {
    const rows = [
      { proposerId: "ai-1", targetId: "p1", expiresAt: 9_000 },
      { proposerId: "p2", targetId: "ai-1", expiresAt: 4_000 },
      { proposerId: "ai-1", targetId: "p3" }, // open-ended
      { proposerId: "ai-1", targetId: "p4", expiresAt: 500 }, // already over
      { proposerId: "p5", targetId: "p6", expiresAt: 2_000 } // not theirs
    ];
    expect(nextSupplyAgreementEnd(rows, "ai-1", now)).toBe(4_000);
  });
  it("is undefined when none of theirs has an end still to come", () => {
    expect(nextSupplyAgreementEnd([{ proposerId: "ai-1", targetId: "p3" }, { proposerId: "ai-1", targetId: "p4", expiresAt: now }], "ai-1", now)).toBeUndefined();
    expect(nextSupplyAgreementEnd(undefined, "ai-1", now)).toBeUndefined();
  });
});
