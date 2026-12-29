import { describe, expect, it } from "vitest";
import { waitingAttackNote } from "./client-regiments-waiting-attack-note.js";

describe("waitingAttackNote", () => {
  const at = (targetX: number, musterTileKey = "1,2") => ({ targetX, targetY: 5, musterTileKey });

  it("names the target of the attack waiting on this flag, or counts them", () => {
    expect(waitingAttackNote([at(4)], { x: 1, y: 2 })).toBe("Attacks (4, 5) when they arrive.");
    expect(waitingAttackNote([at(4), at(6)], { x: 1, y: 2 })).toBe("Attacks 2 tiles when they arrive.");
    expect(waitingAttackNote([at(4, "9,9")], { x: 1, y: 2 })).toBe("");
  });
});
