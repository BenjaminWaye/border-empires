import { describe, expect, it } from "vitest";

import { createInitialState } from "../client-state/client-state.js";
import { menuActionsForSingleTile } from "./client-tile-action-logic.js";
import type { Tile } from "../client-types.js";
import { openDiplomacyForPlayer, takeRequestedDiplomacyTarget } from "../client-tile-action-diplomacy/client-tile-action-diplomacy.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

const baseDeps = {
  keyFor,
  parseKey: (k: string) => {
    const [x, y] = k.split(",").map(Number);
    return { x, y };
  },
  wrapX: (x: number) => x,
  wrapY: (y: number) => y,
  terrainAt: () => "LAND" as const,
  chebyshevDistanceClient: () => 0,
  isTileOwnedByAlly: () => false,
  hostileObservatoryProtectingTile: () => undefined,
  abilityCooldownRemainingMs: () => 0,
  formatCooldownShort: () => "",
  pushFeed: () => undefined,
  hideTileActionMenu: () => undefined,
  selectedTile: () => undefined,
  renderHud: () => undefined,
  requireAuthedSession: () => true,
  ws: { readyState: 1, send: () => undefined },
  attackPreviewDetailForTarget: () => undefined,
  attackPreviewPendingForTarget: () => false,
  attackPreviewManpowerCostForTarget: () => undefined,
  pickOriginForTarget: () => undefined,
  buildDetailTextForAction: () => undefined,
  developmentSlotSummary: () => ({ used: 0, limit: 3, available: 3, busy: 0 }),
  developmentSlotReason: () => "",
  structureGoldCost: () => 0,
  structureCostText: () => "",
  supportedOwnedTownsForTile: () => [],
  supportedOwnedDocksForTile: () => [],
  townHasSupportStructure: () => false,
  activeTruceWithPlayer: () => undefined,
  pendingTruceWithPlayer: () => undefined,
  ownerSpawnShieldActive: () => false
} as const;

const rivalTile: Tile = { x: 4, y: 5, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED" };
const truceRequest = (fromPlayerId: string, toPlayerId: string) => ({
  id: `truce-${fromPlayerId}-${toPlayerId}`,
  fromPlayerId,
  toPlayerId,
  createdAt: 1,
  expiresAt: Date.now() + 60_000,
  durationHours: 12 as const
});

describe("Reveal Empire on the tile menu", () => {
  const rowFor = (options: { ownerId?: string; revealed?: string[]; deps?: object }) => {
    const state = createInitialState();
    state.me = "me";
    state.techIds = ["beacon-towers"];
    state.activeRevealTargets = options.revealed ?? [];
    return menuActionsForSingleTile(state, { ...rivalTile, ownerId: options.ownerId ?? "ai-1" }, { ...baseDeps, ...options.deps } as never).find((action) => action.id === "reveal_empire");
  };
  const allied = { isTileOwnedByAlly: () => true };
  const truced = { activeTruceWithPlayer: () => ({ otherPlayerId: "ai-1", otherPlayerName: "AI", startedAt: 1, endsAt: Date.now() + 60_000, createdByPlayerId: "me" }) };

  it("is offered on a rival, also to switch, but never on Insurgents", () => {
    expect(rowFor({})).toMatchObject({ label: "Reveal Empire", disabled: false });
    expect(rowFor({ revealed: ["ai-2"] })).toMatchObject({ label: "Reveal Empire", disabled: false });
    expect(rowFor({ ownerId: "barbarian-1" })).toBeUndefined();
  });

  it("can only be cancelled once the empire is an ally or under truce", () => {
    expect(rowFor({ deps: allied })).toBeUndefined();
    expect(rowFor({ revealed: ["ai-1"], deps: allied })).toMatchObject({ label: "Cancel Reveal Empire", disabled: false });
    expect(rowFor({ deps: truced })).toMatchObject({ disabled: true, disabledReason: "Truce active with this empire" });
    expect(rowFor({ revealed: ["ai-1"], deps: truced })).toMatchObject({ label: "Cancel Reveal Empire", disabled: false });
  });
});

describe("tile action diplomacy", () => {
  it("offers one Diplomacy action on a rival tile instead of per-duration truce offers", () => {
    const state = createInitialState();
    state.me = "me";

    const actions = menuActionsForSingleTile(state, rivalTile, baseDeps as never);

    expect(actions.filter((action) => action.id === "diplomacy")).toEqual([
      { id: "diplomacy", label: "Diplomacy", detail: "Offer a truce or fealty" }
    ]);
    expect(actions.map((action) => action.id)).not.toContain("offer_truce_12h" as never);
    expect(actions.map((action) => action.id)).not.toContain("offer_truce_24h" as never);
  });

  it("says when your request to that empire is pending", () => {
    const state = createInitialState();
    state.me = "me";
    state.outgoingTruceRequests = [truceRequest("me", "ai-1")];

    const actions = menuActionsForSingleTile(state, rivalTile, baseDeps as never);

    expect(actions.find((action) => action.id === "diplomacy")).toMatchObject({ detail: "Your request is pending" });
  });

  it("floats Diplomacy to the top when that empire sent you a request", () => {
    const state = createInitialState();
    state.me = "me";
    state.incomingTruceRequests = [truceRequest("ai-1", "me")];

    const actions = menuActionsForSingleTile(state, rivalTile, baseDeps as never);

    expect(actions.find((action) => action.id === "diplomacy")).toMatchObject({
      detail: "They sent you a request -- respond",
      recommended: true
    });
  });

  it("is not affected by requests or truces with a different empire", () => {
    const state = createInitialState();
    state.me = "me";
    state.outgoingTruceRequests = [truceRequest("me", "ai-2")];
    state.activeTruces = [{ otherPlayerId: "ai-2", otherPlayerName: "AI 2", startedAt: 1, endsAt: Date.now() + 60_000, createdByPlayerId: "me" }];

    const actions = menuActionsForSingleTile(state, rivalTile, baseDeps as never);

    expect(actions.find((action) => action.id === "diplomacy")).toMatchObject({ detail: "Offer a truce or fealty" });
    expect(actions.find((action) => action.id === "break_truce")).toBeUndefined();
  });

  it("shows the truce and keeps Break Truce when a truce is active with that empire", () => {
    const state = createInitialState();
    state.me = "me";

    const actions = menuActionsForSingleTile(state, rivalTile, {
      ...baseDeps,
      activeTruceWithPlayer: (playerId?: string | null) =>
        playerId === "ai-1" ? { otherPlayerId: "ai-1", otherPlayerName: "AI 1", startedAt: 1, endsAt: Date.now() + 60_000, createdByPlayerId: "me" } : undefined
    } as never);

    expect(actions.find((action) => action.id === "diplomacy")).toMatchObject({ detail: "Truce active" });
    expect(actions.find((action) => action.id === "break_truce")).toMatchObject({ label: "Break Truce", disabled: false });
  });

  it("offers Diplomacy on an ally's tile, where there were no diplomacy actions before", () => {
    const state = createInitialState();
    state.me = "me";
    state.allies = ["ai-1"];

    const actions = menuActionsForSingleTile(state, rivalTile, {
      ...baseDeps,
      isTileOwnedByAlly: () => true,
      pickOriginForTarget: () => ({ x: 4, y: 4, terrain: "LAND", ownerId: "me" })
    } as never);

    expect(actions[0]).toMatchObject({ id: "diplomacy", detail: "Bound by oath" });
    expect(actions[1]).toMatchObject({ id: "launch_attack", disabled: false, detail: "Bound by fealty: attacking means breaking the oath (24h notice)" });
  });

  it("disables Launch Attack on an ally's tile while the alliance break notice runs", () => {
    const state = createInitialState();
    state.me = "me";
    state.allies = ["ai-1"];
    state.activeAllianceBreaks = [{ otherPlayerId: "ai-1", otherPlayerName: "AI 1", startedAt: 1, endsAt: Date.now() + 5 * 60 * 60_000, createdByPlayerId: "me" }];

    const actions = menuActionsForSingleTile(state, rivalTile, {
      ...baseDeps,
      isTileOwnedByAlly: () => true,
      pickOriginForTarget: () => ({ x: 4, y: 4, terrain: "LAND", ownerId: "me" })
    } as never);

    expect(actions.find((action) => action.id === "launch_attack")).toMatchObject({ disabled: true, disabledReason: "Oath ends in 5h; attack after that" });
  });

  it("does not offer to break an alliance with an ally that doesn't border you", () => {
    const state = createInitialState();
    state.me = "me";
    state.allies = ["ai-1"];

    const actions = menuActionsForSingleTile(state, rivalTile, { ...baseDeps, isTileOwnedByAlly: () => true } as never);

    expect(actions.find((action) => action.id === "launch_attack")).toMatchObject({
      disabled: true,
      disabledReason: "That House doesn't border your territory or a linked dock"
    });
  });

  it("turns Launch Attack on a truced empire into a break-the-truce prompt, or blocks it under a Court armistice", () => {
    const state = createInitialState();
    state.me = "me";
    const truce = { otherPlayerId: "ai-1", otherPlayerName: "AI 1", startedAt: 1, endsAt: Date.now() + 60_000, createdByPlayerId: "me" };
    const withTruce = (origin?: "court") => ({
      ...baseDeps,
      pickOriginForTarget: () => ({ x: 4, y: 4, terrain: "LAND", ownerId: "me" }),
      activeTruceWithPlayer: (playerId?: string | null) => (playerId === "ai-1" ? { ...truce, ...(origin ? { origin } : {}) } : undefined)
    });

    expect(menuActionsForSingleTile(state, rivalTile, withTruce() as never).find((action) => action.id === "launch_attack")).toMatchObject({
      disabled: false,
      detail: "Truce with AI 1: attacking means breaking it first"
    });
    expect(menuActionsForSingleTile(state, rivalTile, withTruce("court") as never).find((action) => action.id === "launch_attack")).toMatchObject({
      disabled: true,
      disabledReason: "Court armistice: no attacks until it ends"
    });
    // A truced tile you can't reach keeps its "no bordering origin" block: breaking would buy nothing.
    expect(
      menuActionsForSingleTile(state, rivalTile, { ...withTruce(), pickOriginForTarget: () => undefined } as never).find((action) => action.id === "launch_attack")
    ).toMatchObject({ disabled: true, disabledReason: "No bordering origin tile or linked dock" });
  });

  it("never offers diplomacy on a barbarian-owned tile, including the settled barbarian-1 id", () => {
    const state = createInitialState();
    state.me = "me";

    for (const ownerId of ["barbarian", "barbarian-1"]) {
      const tile: Tile = { x: 4, y: 5, terrain: "LAND", ownerId, ownershipState: "SETTLED" };
      const actions = menuActionsForSingleTile(state, tile, baseDeps as never);

      expect(actions.find((action) => action.id === "diplomacy")).toBeUndefined();
      expect(actions.find((action) => action.id === "break_truce")).toBeUndefined();
    }
  });
});

describe("openDiplomacyForPlayer", () => {
  // 2026-11-21: this opened the old pre-v2 Alliances side panel (activePanel "alliance"), now deleted.
  it("requests the v2 Diplomacy deal for the player instead of the old Alliances panel", () => {
    const state = createInitialState();

    openDiplomacyForPlayer(state, "ai-1");

    expect(state.requestedDiplomacyTargetId).toBe("ai-1");
    expect(state.activePanel).toBeNull();
  });
});

describe("takeRequestedDiplomacyTarget", () => {
  it("hands the request over once", () => {
    const state = createInitialState();
    openDiplomacyForPlayer(state, "ai-2");
    expect(takeRequestedDiplomacyTarget(state)).toBe("ai-2");
    expect(takeRequestedDiplomacyTarget(state)).toBeUndefined();
  });
});

describe("takeRequestedDiplomacyTarget while the game is hidden", () => {
  // A Diplomacy tap just before sign-in / lobby / reconnect hid the HUD must not open the deal later.
  it("drops the request instead of keeping it", () => {
    const state = createInitialState();
    openDiplomacyForPlayer(state, "ai-3");
    expect(takeRequestedDiplomacyTarget(state, false)).toBeUndefined();
    expect(takeRequestedDiplomacyTarget(state)).toBeUndefined();
  });
});
