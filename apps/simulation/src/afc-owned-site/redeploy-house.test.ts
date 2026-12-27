// Owner, 2026-11-29: a knocked-out human House must not land again on its own
// (a player was respawned automatically and said that should not be possible).
// It waits, landless, until its player presses Redeploy (REDEPLOY_HOUSE).
import { describe, expect, it, vi } from "vitest";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { SimulationRuntime } from "../runtime/runtime.js";
import { buildPlayer, collectEvents, submitRedeployHouse } from "../runtime/runtime.test-helpers.js";
import { REDEPLOY_NO_SITE_MESSAGE } from "./redeploy-house.js";
import { landlessCause } from "../runtime-player-state-update.js";

type TileSeed = { x: number; y: number; terrain: "LAND"; ownerId?: string; ownershipState?: "SETTLED" };

const openGround = (ownerId?: string): TileSeed[] =>
  Array.from({ length: 81 }, (_, i) => ({ x: 5 + (i % 9), y: 5 + Math.floor(i / 9), terrain: "LAND" as const, ...(ownerId ? { ownerId, ownershipState: "SETTLED" as const } : {}) }));

const buildRuntime = (tiles: TileSeed[], players = [buildPlayer("player-1", { points: 10_000, manpower: 10_000 })]): SimulationRuntime =>
  new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map(players.map((player) => [player.id, player])),
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });

const knockOut = (runtime: SimulationRuntime, playerId: string): void =>
  (runtime as unknown as { respawnIfEliminated(playerId: string, commandId: string): void }).respawnIfEliminated(playerId, "lock-1");

const owns = (runtime: SimulationRuntime, playerId: string): boolean => runtime.exportState().tiles.some((tile) => tile.ownerId === playerId);

const respawnPayloads = (seen: SimulationEvent[], playerId: string): Array<Record<string, unknown>> =>
  seen.flatMap((event) =>
    event.eventType === "PLAYER_MESSAGE" && event.messageType === "PLAYER_RESPAWNED" && event.playerId === playerId ? [JSON.parse(event.payloadJson) as Record<string, unknown>] : []
  );
/** Landings only: a knock-out's own announcement carries `awaitingRedeploy`. */
const respawned = (seen: SimulationEvent[], playerId: string): number => respawnPayloads(seen, playerId).filter((payload) => payload.awaitingRedeploy !== true).length;

const landlessUpdates = (seen: SimulationEvent[], playerId: string): boolean[] =>
  seen.flatMap((event) => {
    if (event.eventType !== "PLAYER_MESSAGE" || event.playerId !== playerId || event.messageType !== "PLAYER_UPDATE") return [];
    const payload = JSON.parse(event.payloadJson) as { landless?: boolean };
    return typeof payload.landless === "boolean" ? [payload.landless] : [];
  });

/** `landlessCause` of each PLAYER_UPDATE that says the House is landless. */
const landlessCauses = (seen: SimulationEvent[], playerId: string): unknown[] =>
  seen.flatMap((event) => {
    if (event.eventType !== "PLAYER_MESSAGE" || event.playerId !== playerId || event.messageType !== "PLAYER_UPDATE") return [];
    const payload = JSON.parse(event.payloadJson) as { landless?: boolean; landlessCause?: unknown };
    return payload.landless === true ? [payload.landlessCause] : [];
  });

/** Who elimination-captor.ts says took the most of a House's land. */
const setTopCaptor = (runtime: SimulationRuntime, captorId: string): void => {
  (runtime as unknown as { activityLogs: { topCaptorOf: (playerId: string) => string | undefined } }).activityLogs.topCaptorOf = () => captorId;
};

/** Emits a PLAYER_UPDATE now, as the income tick or a sign-in would. */
const emitUpdate = (runtime: SimulationRuntime, playerId: string): void =>
  (runtime as unknown as { emitPlayerStateUpdate(command: { commandId: string; playerId: string }): void }).emitPlayerStateUpdate({ commandId: `update:${playerId}`, playerId });

const rejection = (seen: SimulationEvent[], commandId: string): { code?: string; message?: string } | undefined => {
  const event = seen.find((candidate) => candidate.eventType === "COMMAND_REJECTED" && candidate.commandId === commandId);
  return event as { code?: string; message?: string } | undefined;
};

describe("REDEPLOY_HOUSE", () => {
  it("leaves a knocked-out human House landless instead of landing it at once", () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);

    knockOut(runtime, "player-1");

    expect(owns(runtime, "player-1")).toBe(false);
    expect(respawned(seen, "player-1")).toBe(0);
    // Announced at once (the gateway's Empire Fell email, sent while the player may be offline) ...
    expect(respawnPayloads(seen, "player-1")).toEqual([{ reason: "eliminated", awaitingRedeploy: true, fellAt: 1_000 }]);
    // ... and the live PLAYER_UPDATE tells the client to show "Your empire fell" + Redeploy.
    expect(landlessUpdates(seen, "player-1").at(-1)).toBe(true);
  });

  it("does not land a knocked-out House when its player signs in again", () => {
    const runtime = buildRuntime(openGround());
    knockOut(runtime, "player-1");

    expect(runtime.ensurePlayerHasSpawnTerritory("player-1", undefined, undefined, { firstLandingOnly: true })).toBe(false);
    expect(owns(runtime, "player-1")).toBe(false);
    // A brand-new House still lands on its first sign-in.
    expect(runtime.ensurePlayerHasSpawnTerritory("newcomer", undefined, undefined, { firstLandingOnly: true })).toBe(true);
  });

  it("lands the House when its player presses Redeploy, with the empire-fell notice", async () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    knockOut(runtime, "player-1");

    submitRedeployHouse(runtime, "player-1", "redeploy-1");

    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    expect(respawned(seen, "player-1")).toBe(1);
    expect(runtime.peekRespawnNoticeForPlayer("player-1")).toMatchObject({ reasonCode: "eliminated" });
    expect(seen.some((event) => event.eventType === "COMMAND_RESOLVED" && event.commandId === "redeploy-1")).toBe(true);
    // The landing is flagged so the gateway sends no second Empire Fell email.
    expect(respawnPayloads(seen, "player-1").at(-1)).toMatchObject({ reason: "eliminated", requested: true });
    expect(landlessUpdates(seen, "player-1").at(-1)).toBe(false);
  });

  // Playtest 2026-12: after Redeploy the camera stayed on the old, now unexplored, spot. The clients move it to
  // the notice's spawnTileKey, which only came with the next sign-in.
  it("carries the landing notice on the landing's own update, once", async () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    const notices = (): unknown[] =>
      seen.flatMap((event) => {
        if (event.eventType !== "PLAYER_MESSAGE" || event.messageType !== "PLAYER_UPDATE") return [];
        const payload = JSON.parse(event.payloadJson) as { respawnNotice?: unknown };
        return payload.respawnNotice ? [payload.respawnNotice] : [];
      });
    knockOut(runtime, "player-1");
    emitUpdate(runtime, "player-1");
    expect(notices()).toEqual([]);

    submitRedeployHouse(runtime, "player-1", "redeploy-1");
    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    emitUpdate(runtime, "player-1");
    emitUpdate(runtime, "player-1");

    const landed = runtime.peekRespawnNoticeForPlayer("player-1");
    expect(landed?.spawnTileKey).toMatch(/^\d+,\d+$/);
    expect(notices()).toEqual([landed]);
  });

  // Regression: the landless card read the last *landed* notice, so it named nobody on a first knock-out and the
  // previous captor on a second. The landless update now carries the notice still waiting for Redeploy.
  it("names this knock-out's captor on the landless update, not the previous one", async () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    setTopCaptor(runtime, "ai-4");
    knockOut(runtime, "player-1");
    // Playtest Run 7: the card says when, too.
    expect(landlessCauses(seen, "player-1").at(-1)).toEqual({ fellToPlayerId: "ai-4", fellAt: 1_000 });

    submitRedeployHouse(runtime, "player-1", "redeploy-1");
    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    for (const tile of runtime.exportState().tiles.filter((candidate) => candidate.ownerId === "player-1")) {
      (runtime as unknown as { replaceTileState(key: string, tile: unknown): void }).replaceTileState(`${tile.x},${tile.y}`, { ...tile, ownerId: undefined, ownershipState: undefined, afc: undefined });
    }
    setTopCaptor(runtime, "player-2");
    knockOut(runtime, "player-1");

    expect(owns(runtime, "player-1")).toBe(false);
    expect(landlessCauses(seen, "player-1").at(-1)).toEqual({ fellToPlayerId: "player-2", fellAt: 1_000 });
    expect(runtime.peekRespawnNoticeForPlayer("player-1")?.fellToPlayerId).toBe("ai-4");
  });

  // Review of #3355: after a restart the knock-out's notice is gone and Redeploy makes a fresh one stamped with the
  // press, which the landed card read as "Your empire fell just now".
  it("marks a notice rebuilt after a restart as having no knock-out time", async () => {
    // A runtime booted with the House already landless and no saved knock-out: it fell before the record existed.
    const runtime = buildRuntime(openGround());
    expect(owns(runtime, "player-1")).toBe(false);

    submitRedeployHouse(runtime, "player-1", "redeploy-1");

    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    expect(runtime.peekRespawnNoticeForPlayer("player-1")).toMatchObject({ reasonCode: "eliminated", fellAtUnknown: true });
  });

  it("sends no knock-out time for a rebuilt notice still waiting (a Redeploy that found no site)", () => {
    const pending = { at: 5_000, reasonCode: "eliminated" as const, fellAtUnknown: true };
    expect(landlessCause({ pendingRespawnNoticeFor: () => pending, topCaptorOf: () => "ai-4" }, "player-1")).toEqual({ fellToPlayerId: "ai-4" });
  });

  it("keeps the knock-out's own time on a Redeploy with its notice still pending", async () => {
    const runtime = buildRuntime(openGround());
    knockOut(runtime, "player-1");
    submitRedeployHouse(runtime, "player-1", "redeploy-1");
    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    const notice = runtime.peekRespawnNoticeForPlayer("player-1");
    expect(notice?.at).toBe(1_000);
    expect(notice?.fellAtUnknown).toBeUndefined();
  });

  // Review of #3152: a House that fell before its knock-out was saved with the player has only the flip log after a deploy.
  it("names the captor from the persisted flip log after a restart, when no notice is pending", () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    runtime.restoreActivityLogs({ flips: [{ tileId: "30,30", x: 30, y: 30, fromOwner: "player-1", toOwner: "player-2", at: 900 }], combat: [], personalImpacts: [] });

    emitUpdate(runtime, "player-1");

    expect(landlessCauses(seen, "player-1").at(-1)).toEqual({ fellToPlayerId: "player-2" });
  });

  it("does not let a pending sign-in recovery notice hide who took the land", () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    runtime.restoreActivityLogs({ flips: [{ tileId: "30,30", x: 30, y: 30, fromOwner: "player-1", toOwner: "ai-4", at: 900 }], combat: [], personalImpacts: [] });
    (runtime as unknown as { pendingRespawnNoticeByPlayerId: Map<string, unknown> }).pendingRespawnNoticeByPlayerId.set("player-1", { reasonCode: "auth_recovery", at: 900 });

    emitUpdate(runtime, "player-1");

    expect(landlessCauses(seen, "player-1").at(-1)).toEqual({ fellToPlayerId: "ai-4" });
  });

  it("sends only when the land fell when nobody is known to have taken it", () => {
    const runtime = buildRuntime(openGround());
    const seen = collectEvents(runtime);
    knockOut(runtime, "player-1");
    expect(landlessCauses(seen, "player-1").at(-1)).toEqual({ fellAt: 1_000 });
  });

  it("sends a landless House's Withdraw and redeploy through Redeploy, so it counts", async () => {
    const runtime = buildRuntime(openGround());
    knockOut(runtime, "player-1");

    runtime.submitCommand({ commandId: "withdraw-1", sessionId: "session-1", playerId: "player-1", clientSeq: 1, issuedAt: 1_000, type: "WITHDRAW_AND_REDEPLOY", payloadJson: "{}" });

    await vi.waitFor(() => expect(owns(runtime, "player-1")).toBe(true));
    expect(runtime.exportState().players.find((player) => player.id === "player-1")?.redeploys).toBe(1);
  });

  it("treats barbarians as AI-controlled, not as a House waiting for Redeploy", () => {
    const runtime = buildRuntime(openGround(), [buildPlayer("barbarian-1", { isAi: false })]);
    const seen = collectEvents(runtime);

    knockOut(runtime, "barbarian-1");

    expect(respawnPayloads(seen, "barbarian-1").some((payload) => payload.awaitingRedeploy === true)).toBe(false);
  });

  it("refuses a House that still holds land, and takes none of it", async () => {
    const runtime = buildRuntime([...openGround(), { x: 30, y: 30, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" }]);
    const seen = collectEvents(runtime);

    submitRedeployHouse(runtime, "player-1", "redeploy-holding");

    await vi.waitFor(() => expect(rejection(seen, "redeploy-holding")).toMatchObject({ code: "REDEPLOY_INVALID" }));
    expect(runtime.exportState().tiles.filter((tile) => tile.ownerId === "player-1")).toHaveLength(1);
  });

  it("refuses while no landing site is free, leaving the House to try again", async () => {
    const runtime = buildRuntime(openGround("rival"), [buildPlayer("player-1"), buildPlayer("rival")]);
    const seen = collectEvents(runtime);
    knockOut(runtime, "player-1");

    submitRedeployHouse(runtime, "player-1", "redeploy-full");

    await vi.waitFor(() => expect(rejection(seen, "redeploy-full")).toMatchObject({ code: "REDEPLOY_INVALID", message: REDEPLOY_NO_SITE_MESSAGE }));
    expect(owns(runtime, "player-1")).toBe(false);
  });

  it("still lands a knocked-out AI House at once", () => {
    const runtime = buildRuntime(openGround(), [buildPlayer("ai-1", { isAi: true, points: 10_000, manpower: 10_000 })]);

    knockOut(runtime, "ai-1");

    expect(owns(runtime, "ai-1")).toBe(true);
  });
});
