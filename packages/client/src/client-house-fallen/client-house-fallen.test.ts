import { beforeEach, describe, expect, it } from "vitest";
import { pendingActionMarkers, resetActionMarkers, showActionMarker } from "../client-action-markers/client-action-markers.js";
import { handleIntelResult } from "../client-network/client-network-intel-result.js";
import { createInitialState } from "../client-state/client-state.js";

const labels = () => pendingActionMarkers().map(({ x, y, label }) => ({ x, y, label }));
const receive = (msg: Record<string, unknown>, name?: string) => {
  const state = createInitialState();
  state.me = "me";
  if (name) state.playerNames.set("h1", name);
  return { state, handled: handleIntelResult({ type: "HOUSE_FALLEN", ...msg }, state, () => {}, () => {}) };
};

beforeEach(() => resetActionMarkers());

describe("HOUSE_FALLEN", () => {
  it("replaces the fight's Victory marker and posts to the Chronicle", () => {
    showActionMarker(4, 5, "Victory");
    const { state, handled } = receive({ fallenPlayerId: "h1", x: 4, y: 5 }, "House Thornwald");
    expect(handled).toBe(true);
    expect(labels()).toEqual([{ x: 4, y: 5, label: "House Thornwald has fallen" }]);
    expect(state.feed[0]).toMatchObject({ title: "House Thornwald has fallen", text: "You took its last land at (4, 5).", severity: "success", focusX: 4, focusY: 5 });
  });

  it("never shows a raw id, and ignores a malformed message", () => {
    receive({ fallenPlayerId: "h1", x: 4, y: 5 });
    expect(labels()).toEqual([{ x: 4, y: 5, label: "A rival House has fallen" }]);
    resetActionMarkers();
    expect(receive({ fallenPlayerId: "h1", x: "4" }).handled).toBe(true);
    expect(labels()).toEqual([]);
  });
});
