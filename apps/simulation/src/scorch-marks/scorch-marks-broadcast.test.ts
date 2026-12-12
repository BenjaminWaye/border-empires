import { describe, expect, it } from "vitest";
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
});
