import { describe, expect, it } from "vitest";
import { createInitialState } from "../client-state/client-state.js";
import { applyAfcStateMessage } from "./client-afc-state.js";

describe("AFC installation outcome", () => {
  // Regression (fast playtest run 13, pt-techtree): "39541.43063623779 population delivered to your core towns."
  it("rounds the population delivered", () => {
    const state = createInitialState();
    applyAfcStateMessage(state, { afcInstallationOutcome: { deliveredPopulation: 39541.43063623779 } });
    expect(state.afcInstallationOutcome).toBe("39,541 population delivered to your core towns.");
  });
});
