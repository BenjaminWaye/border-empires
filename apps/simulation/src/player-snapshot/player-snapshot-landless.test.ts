import { expect, it } from "vitest";
import { buildPlayerSubscriptionSnapshot } from "./player-snapshot.js";
import { SimulationRuntime } from "../runtime/runtime.js";

const player = (id: string) => ({
  id,
  isAi: false,
  points: 100,
  manpower: 0,
  manpowerUpdatedAt: 0,
  manpowerCapSnapshot: 150,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

// Regression (playtest run 6, pt-predator / pt-optimiser): a House knocked out while offline logged in to
// "Map sync stalled" under "Your empire fell". The login snapshot never said the House was landless, so the
// client's overlay gate (client-map-loading-view.ts) waited for chunks that never come.
it("tells a logging-in player whether their House holds any land", () => {
  const runtime = new SimulationRuntime({
    now: () => 60_000,
    initialPlayers: new Map([["held", player("held")], ["fallen", player("fallen")]]),
    seedTiles: new Map(),
    initialState: {
      tiles: [{ x: 10, y: 10, terrain: "LAND", ownerId: "held", ownershipState: "SETTLED" }],
      activeLocks: []
    }
  });
  const state = runtime.exportState();
  expect(buildPlayerSubscriptionSnapshot("fallen", state).player?.landless).toBe(true);
  expect(buildPlayerSubscriptionSnapshot("held", state).player?.landless).toBe(false);
});
