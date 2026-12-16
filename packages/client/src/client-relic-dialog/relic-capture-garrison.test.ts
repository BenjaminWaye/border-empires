// @vitest-environment happy-dom
// Regression (playtest 2026-12-02): the relic card said "Garrison to activate" with no way to do it and no
// word that the relic sat outside the player's reach, so a captured relic stayed dormant for two sessions.
import { afterEach, expect, it, vi } from "vitest";
import type { Tile } from "../client-types.js";
import { createRelicCaptureDialog } from "./relic-capture-dialog.js";
import { installRelicCaptureGarrison, resetRelicCaptureGarrisonForTest } from "./relic-capture-garrison.js";

const RELIC = { type: "BASTION_FRAME", relicVersion: 1, remainingUses: 12 } as const;

const install = (opts: { inReach: boolean; queued?: boolean; garrisoned?: boolean }) => {
  const relic: Tile = { x: 5, y: 6, terrain: "LAND", ownerId: "me", ownershipState: opts.garrisoned ? "SETTLED" : "FRONTIER", naturalWonder: { ...RELIC } };
  const state = {
    tiles: new Map([["5,6", relic]]), me: "me",
    serverReach: new Set(opts.inReach ? ["5,6"] : []), serverReachRevision: 1,
    tilesRevision: 0, myReach: undefined, myReachRevisionAtCompute: "",
    developmentQueue: opts.queued ? [{ kind: "SETTLE", tileKey: "5,6" }] : [],
    settleProgressByTile: new Map(), autoSettleTargets: new Set<string>(),
    selected: undefined as { x: number; y: number } | undefined, camX: 0, camY: 0, camSubX: 0, camSubY: 0
  };
  const garrisonSelected = vi.fn();
  installRelicCaptureGarrison(state as unknown as Parameters<typeof installRelicCaptureGarrison>[0], garrisonSelected, () => undefined);
  return { state, garrisonSelected };
};

const open = () => {
  const dialog = createRelicCaptureDialog({ ...RELIC }, false, true, { x: 5, y: 6 });
  document.body.append(dialog);
  return dialog;
};

afterEach(() => {
  resetRelicCaptureGarrisonForTest();
  document.body.replaceChildren();
});

it("offers Garrison now on a dormant relic in reach, and garrisons the relic tile when pressed", () => {
  const { state, garrisonSelected } = install({ inReach: true });
  const dialog = open();
  const button = dialog.querySelector<HTMLButtonElement>(".relic-dialog-garrison")!;
  expect(button.hidden).toBe(false);
  expect(dialog.querySelector(".relic-status")?.textContent).toBe("Garrison to activate");
  button.click();
  expect(state.selected).toEqual({ x: 5, y: 6 });
  expect(garrisonSelected).toHaveBeenCalledTimes(1);
});

// Owner rule 2026-12-15: a relic makes its own reach, so it garrisons outside reach like a town or dock.
it("offers Garrison now on a relic outside your reach", () => {
  const { garrisonSelected } = install({ inReach: false });
  const dialog = open();
  const button = dialog.querySelector<HTMLButtonElement>(".relic-dialog-garrison")!;
  expect(button.hidden).toBe(false);
  expect(dialog.querySelector(".relic-status")?.textContent).toBe("Garrison to activate");
  button.click();
  expect(garrisonSelected).toHaveBeenCalledTimes(1);
});

it("shows a garrison already queued as on its way, with no second button", () => {
  install({ inReach: true, queued: true });
  const dialog = open();
  expect(dialog.querySelector<HTMLButtonElement>(".relic-dialog-garrison")?.hidden).toBe(true);
  expect(dialog.querySelector(".relic-status")?.textContent).toBe("Garrison on its way");
});

// Review of #3144: the tile menu's "View relic installation" is how a player gets back to the card after the
// capture; it carried no tile, so the card there never offered Garrison now or said "Outside your reach".
it("offers Garrison now when the card is opened from the tile menu's View relic link", () => {
  install({ inReach: true });
  document.body.innerHTML = `<button type="button" data-relic-state="${encodeURIComponent(JSON.stringify(RELIC))}" data-relic-garrisoned="false" data-relic-x="5" data-relic-y="6">View relic installation</button>`;
  document.querySelector<HTMLButtonElement>("[data-relic-state]")!.click();
  expect(document.querySelector<HTMLButtonElement>(".relic-capture-dialog .relic-dialog-garrison")?.hidden).toBe(false);
});

it("reads the live tile: a relic garrisoned since the capture shows as active, not dormant", () => {
  install({ inReach: true, garrisoned: true });
  const dialog = open();
  expect(dialog.querySelector(".relic-status")?.textContent).toBe("Installation active");
  expect(dialog.querySelector<HTMLButtonElement>(".relic-dialog-garrison")?.hidden).toBe(true);
});
