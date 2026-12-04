import { expect, it } from "vitest";

import { SimulationRuntime } from "./runtime.js";
import { buildPlayer } from "./runtime.test-helpers.js";

// Regression (playtest run 6, pt-predator / pt-optimiser): a House knocked out while offline signed in to
// "Map sync stalled" under "Your empire fell". Only PLAYER_UPDATE said the House was landless, and none comes on
// sign-in, so the client's overlay gate (client-map-loading-view.ts) waited for land that never loads.
it("tells each subscribe reply, live, whether the House holds any land", () => {
  const runtime = new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([["held", buildPlayer("held")], ["fallen", buildPlayer("fallen")]]),
    initialState: {
      tiles: [{ x: 10, y: 10, terrain: "LAND", ownerId: "held", ownershipState: "SETTLED" }],
      activeLocks: []
    }
  });
  const fallen = runtime.fogMemoryFor("fallen");
  expect(fallen.landless).toBe(true);
  expect(fallen.landlessCause).toEqual({});
  const held = runtime.fogMemoryFor("held");
  expect(held.landless).toBe(false);
  expect(held.landlessCause).toEqual({});
});
