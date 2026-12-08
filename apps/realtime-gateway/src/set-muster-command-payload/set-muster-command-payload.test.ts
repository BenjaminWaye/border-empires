import { describe, expect, it } from "vitest";
import { setMusterCommandPayload, upgradeMusterCapCommandPayload } from "./set-muster-command-payload.js";

describe("setMusterCommandPayload", () => {
  it("forwards the flag's chosen commitment so the attack it fires uses it", () => {
    expect(setMusterCommandPayload({ x: 1, y: 2, mode: "MARCH", targetX: 3, targetY: 4, commitManpower: 120 })).toEqual({
      x: 1,
      y: 2,
      mode: "MARCH",
      targetX: 3,
      targetY: 4,
      commitManpower: 120
    });
  });

  it("forwards the flag's standing orders and spending limit", () => {
    expect(setMusterCommandPayload({ x: 1, y: 2, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "house-7", spendCap: 0 })).toEqual({
      x: 1, y: 2, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "house-7", spendCap: 0
    });
  });

  it("omits optional fields the client didn't send", () => {
    expect(setMusterCommandPayload({ x: 1, y: 2, mode: "HOLD" })).toEqual({ x: 1, y: 2, mode: "HOLD" });
  });

  it("drops Hunt Planetary Defense from older clients (removed with Planetary Defense camps)", () => {
    expect(setMusterCommandPayload({ x: 1, y: 2, mode: "ADVANCE", hunt: true, targetX: 3, targetY: 4 })).toEqual({ x: 1, y: 2, mode: "ADVANCE", targetX: 3, targetY: 4 });
    expect(setMusterCommandPayload({ x: 1, y: 2, mode: "HOLD", hunt: true })).toEqual({ x: 1, y: 2, mode: "HOLD" });
  });
});

describe("upgradeMusterCapCommandPayload", () => {
  it("forwards fitManpower so a big manual commitment can expand the flag to hold it", () => {
    expect(upgradeMusterCapCommandPayload({ x: 1, y: 2, fitManpower: 900 })).toEqual({ x: 1, y: 2, fitManpower: 900 });
  });

  it("stays a plain one-press upgrade without it", () => {
    expect(upgradeMusterCapCommandPayload({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});
