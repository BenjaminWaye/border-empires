import { describe, expect, it } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";
import { emitScorchMarks } from "./scorch-marks-broadcast.js";

describe("scorch mark broadcast", () => {
  it("announces burnt tiles to every player under a burn id derived from the command", () => {
    const sent: Array<{ command: { commandId: string; playerId: string }; payload: Record<string, unknown> }> = [];
    emitScorchMarks((command, payload) => sent.push({ command, payload }), "cmd-7", 5_000, "siege_engine", [{ x: 4, y: 9 }]);
    expect(sent).toEqual([
      {
        command: { commandId: "cmd-7:scorch", playerId: "__broadcast__" },
        payload: { type: "SCORCH_MARKS", burnId: "cmd-7:scorch", marks: [{ x: 4, y: 9, occurredAt: 5_000, source: "siege_engine" }] }
      }
    ]);
  });

  it("sends nothing when no tile was hit", () => {
    const sent: unknown[] = [];
    emitScorchMarks((_command, payload) => sent.push(payload), "cmd-8", 5_000, "bombard", []);
    expect(sent).toEqual([]);
  });

  // Review of PR #3290: the strike handler passed the raw payload target, so a fractional, negative or
  // off-map target was broadcast (and kept by the gateway) as a burn.
  it("drops burns that are not on a map tile", () => {
    const sent: Array<Record<string, unknown>> = [];
    emitScorchMarks((_command, payload) => sent.push(payload), "cmd-9", 5_000, "siege_engine", [{ x: -1, y: 2 }, { x: 1.5, y: 2 }, { x: WORLD_WIDTH, y: 0 }, { x: 0, y: WORLD_HEIGHT }]);
    expect(sent).toEqual([]);
    emitScorchMarks((_command, payload) => sent.push(payload), "cmd-10", 5_000, "bombard", [{ x: 3.2, y: 1 }, { x: 3, y: 1 }]);
    expect(sent[0]?.marks).toEqual([{ x: 3, y: 1, occurredAt: 5_000, source: "bombard" }]);
  });
});
