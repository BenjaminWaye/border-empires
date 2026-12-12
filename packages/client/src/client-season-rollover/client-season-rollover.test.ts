// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { refreshMetPlayerIds } from "../client-alliance/client-met-players.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { resetClientForNewSeason } from "./client-season-rollover.js";

// Regression: "met players" is derived from the season's tiles. If a rollover
// kept the previous season's set, the Alliances tab would offer proposals to
// players the new season's map has not shown you yet.
describe("resetClientForNewSeason", () => {
  it("forgets which players were met in the previous season", () => {
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("1,1", { x: 1, y: 1, terrain: "LAND", ownerId: "player-7" } as Tile);
    state.tilesRevision += 1;
    expect(refreshMetPlayerIds(state).has("player-7")).toBe(true);

    resetClientForNewSeason(state);

    expect(state.metPlayerIds.size).toBe(0);
    state.tilesRevision += 1;
    expect(refreshMetPlayerIds(state).size).toBe(0);
  });
});

it("clears the previous campaign's AFC recovery prompt and delivery", () => {
  const state = createInitialState();
  state.afcRecovery = { globalLosses: 20, requiredSince: 1000, pending: { x: 10, y: 10, cost: 210, arrivesAt: 61000, commandId: "order" } };
  state.afcRecoveryPopupOpen = true;
  state.afcRecoveryDismissedKey = "previous-loss";
  resetClientForNewSeason(state);
  expect(state.afcRecovery).toBeUndefined();
  expect(state.afcRecoveryPopupOpen).toBe(false);
  expect(state.afcRecoveryDismissedKey).toBe("");
});

// Review of the flag Orders panel: an open panel's marks never expire, so they stayed on the new world at
// last season's coordinates, and the panel and a Give orders prompt named last season's flag.
it("closes a flag's Orders panel, its map marks and a Give orders prompt", async () => {
  const { showMusterOrdersSheet } = await import("../client-muster-orders/client-muster-orders-sheet.js");
  const { showFlagOrdersPrompt } = await import("../client-muster-orders/client-flag-orders-prompt.js");
  const state = createInitialState();
  state.orderPreview = { from: { x: 3, y: 3 }, tiles: [{ x: 4, y: 3 }] };
  showMusterOrdersSheet({ x: 3, y: 3, mode: "HOLD", status: "", onConfirm: () => undefined });
  showFlagOrdersPrompt(5, 5, () => undefined);
  resetClientForNewSeason(state);
  expect(state.orderPreview).toBeUndefined();
  expect(document.querySelector(".muster-orders-overlay")).toBeNull();
  expect(document.querySelector(".flag-orders-prompt")).toBeNull();
});

// Review of PR #3290: scorch marks were only ever merged in, so a tab open through a rollover kept
// up to 24 h of last season's burns on the new map at the same coordinates.
it("drops the previous season's scorch marks", () => {
  const state = createInitialState();
  state.scorchMarks.set("4,4", { x: 4, y: 4, occurredAt: Date.now(), source: "bombard" });
  resetClientForNewSeason(state);
  expect(state.scorchMarks.size).toBe(0);
});
