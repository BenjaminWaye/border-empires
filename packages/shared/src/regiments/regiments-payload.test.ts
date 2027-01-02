import { describe, expect, it } from "vitest";
import { REGIMENTS_MESSAGE_TYPE, parseRegimentsPayload } from "./regiments.js";

describe("the REGIMENTS push parser", () => {
  // The map overlay (2026-12-26) found `returning` was dropped, so a march home read as a march to a flag.
  it("keeps a march home and where it set off, and the flag a training regiment is for", () => {
    const payload = parseRegimentsPayload({
      type: REGIMENTS_MESSAGE_TYPE,
      enabled: true,
      serverNow: 1,
      regiments: [
        { id: "h", homeX: 1, homeY: 1, size: 64, status: "MARCHING", targetX: 1, targetY: 1, departedAt: 0, arrivesAt: 9, returning: true, fromX: 5, fromY: 1 },
        { id: "t", homeX: 1, homeY: 1, size: 100, status: "TRAINING", readyAt: 9, forFlagX: 5, forFlagY: 1 }
      ]
    });
    expect(payload?.regiments[0]).toMatchObject({ returning: true, fromX: 5, fromY: 1 });
    expect(payload?.regiments[1]).toMatchObject({ forFlagX: 5, forFlagY: 1 });
  });
});
