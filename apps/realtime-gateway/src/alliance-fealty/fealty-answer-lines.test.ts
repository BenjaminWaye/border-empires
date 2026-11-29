import { describe, expect, it } from "vitest";

import { fealtyAnswerLines } from "./fealty-answer-lines.js";

describe("fealtyAnswerLines", () => {
  const names = { proposerName: "Lena", answererName: "Gerald" };

  it("names who swore to whom, from the recorded liege", () => {
    expect(fealtyAnswerLines({ ...names, answererIsLiege: true, accepted: true })).toEqual({ toProposer: "Gerald accepted your fealty.", toAnswerer: "You accepted Lena's fealty." });
    expect(fealtyAnswerLines({ ...names, answererIsLiege: false, accepted: true })).toEqual({ toProposer: "Gerald swore fealty to you.", toAnswerer: "You swore fealty to Lena." });
  });

  it("keeps the word 'declined' in every refusal, which the client's warn tone keys on", () => {
    for (const answererIsLiege of [true, false]) {
      const lines = fealtyAnswerLines({ ...names, answererIsLiege, accepted: false });
      expect(lines.toProposer).toContain("declined");
      expect(lines.toAnswerer).toContain("declined");
      expect(`${lines.toProposer} ${lines.toAnswerer}`).not.toMatch(/allian|\bally\b/i);
    }
  });
});
