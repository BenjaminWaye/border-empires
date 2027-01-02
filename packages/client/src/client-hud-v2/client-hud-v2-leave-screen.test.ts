import { expect, it } from "vitest";
import { marchRival, setMarchRival } from "../client-regiments/client-regiments-rival.js";
import { createInitialState } from "../client-state/client-state.js";
import { leaveScreen } from "./client-hud-v2-leave-screen.js";

it("forgets the House \"March on them\" led to once the Regiments page closes, not before", () => {
  setMarchRival("foe");
  leaveScreen(createInitialState(), "diplomacy");
  expect(marchRival()).toBe("foe");
  leaveScreen(createInitialState(), "regiments");
  expect(marchRival()).toBeUndefined();
});
