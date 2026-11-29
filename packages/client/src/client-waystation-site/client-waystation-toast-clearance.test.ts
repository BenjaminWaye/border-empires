// First-15 playtest round 3 (pt-warlord): a waystation's "Activate" card sat under the "Dev 0/3" tracker pill, so
// only "...tivate" showed. The card now moves below any tracker pill it would meet.
import { describe, expect, it } from "vitest";
import { toastAnchorClearOf } from "./client-waystation-toast-clearance.js";

describe("toastAnchorClearOf", () => {
  const pill = { left: 10, top: 110, right: 200, bottom: 140 };

  it("moves a card that would sit under a pill down below it", () => {
    const anchor = toastAnchorClearOf(120, 150, 168, 76, [pill]);
    expect(anchor - 76).toBeGreaterThanOrEqual(pill.bottom);
  });

  it("leaves a card clear of every pill where it is", () => {
    expect(toastAnchorClearOf(400, 150, 168, 76, [pill])).toBe(150);
  });
});
