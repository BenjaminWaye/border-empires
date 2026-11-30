import { describe, expect, it } from "vitest";
import { applyInitColorFields } from "./init-color-fields.js";
import { colorPickRejection } from "./color-pick-rejection.js";
import { TakenColorSet } from "./taken-color-set.js";

// UI review 2026-11-30: three fresh players in a row were sent a provisional tileColor too close to an AI House
// (#f3c300, House Brassmoor), opened the colour step on it, and were refused on Enter the map.
const BRASSMOOR = { playerId: "ai-1", name: "House Brassmoor", color: "#f3c300" };
const taken = (): TakenColorSet => new TakenColorSet([BRASSMOOR.color], [BRASSMOOR]);

describe("INIT colour fields", () => {
  it("swaps a refused provisional colour for a free one for a player on the colour step", () => {
    const player: Record<string, unknown> = { profileNeedsSetup: true, tileColor: "#ded935" };
    expect(colorPickRejection("#ded935", taken())).toBeDefined();
    applyInitColorFields(player, taken());
    expect(player.tileColor).not.toBe("#ded935");
    expect(colorPickRejection(player.tileColor as string, taken())).toBeUndefined();
    expect(player.tileColor).toBe((player.suggestedColors as string[])[0]);
  });

  it("keeps a free provisional colour", () => {
    const player: Record<string, unknown> = { profileNeedsSetup: true, tileColor: "#1e40af" };
    applyInitColorFields(player, taken());
    expect(player.tileColor).toBe("#1e40af");
  });

  it("keeps a stored colour: SET_PROFILE accepts it unchanged", () => {
    const player: Record<string, unknown> = { profileNeedsSetup: true, tileColor: "#ded935" };
    applyInitColorFields(player, taken(), "#ded935");
    expect(player.tileColor).toBe("#ded935");
  });

  it("leaves a founded player's colour alone", () => {
    const player: Record<string, unknown> = { profileNeedsSetup: false, tileColor: "#ded935" };
    applyInitColorFields(player, taken());
    expect(player.tileColor).toBe("#ded935");
  });
});
