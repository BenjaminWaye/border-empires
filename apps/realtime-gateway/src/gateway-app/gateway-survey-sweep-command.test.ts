import { describe, expect, it, vi } from "vitest";
import { ClientMessageSchema } from "@border-empires/shared";
import { dispatchAfcOrRevealCommand } from "./gateway-afc-and-reveal-command.js";

// Fast playtest run 2, pt-techtree: Survey Sweep was dropped here as an ignored legacy message, so the player
// saw the pulse and never a result.
describe("Survey Sweep crosses the gateway", () => {
  it("forwards the tower tile with durable metadata", async () => {
    const request = { type: "SURVEY_SWEEP", x: 10, y: 11, commandId: "sweep", clientSeq: 1 };
    expect(ClientMessageSchema.safeParse(request).success).toBe(true);
    const dispatch = vi.fn(async () => {});
    expect(await dispatchAfcOrRevealCommand(request, dispatch)).toBe(true);
    expect(dispatch).toHaveBeenCalledWith("SURVEY_SWEEP", { x: 10, y: 11 }, true);
  });
});
