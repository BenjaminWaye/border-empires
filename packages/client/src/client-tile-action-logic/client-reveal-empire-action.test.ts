import { describe, expect, it } from "vitest";
import { revealEmpireAction } from "./client-reveal-empire-action.js";

describe("revealEmpireAction", () => {
  it("lets you switch while another empire is revealed, so a knocked-out one can't block the slot", () => {
    const action = revealEmpireAction(false, true, true);
    expect(action.disabled).toBeFalsy();
    expect(action.cost).toContain("instead of the empire you reveal now");
  });

  it("cancels the empire you reveal, and needs Augury Office otherwise", () => {
    expect(revealEmpireAction(true, true, true)).toMatchObject({ label: "Cancel Reveal Empire" });
    expect(revealEmpireAction(true, true, true).disabled).toBeFalsy();
    expect(revealEmpireAction(false, false, false)).toMatchObject({ disabled: true, disabledReason: "Requires Augury Office" });
  });
});
