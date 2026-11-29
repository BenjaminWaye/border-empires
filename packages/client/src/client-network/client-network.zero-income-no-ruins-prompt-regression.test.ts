// Regression: a zero-income PLAYER_UPDATE used to pop a "Maybe your empire is
// in ruins" modal with a reload-to-respawn button. Zero income does not mean
// elimination; real eliminations arrive as a respawn notice and open the
// "Your empire fell" overlay. The guess-modal was removed; this pins both.
import { afterEach, describe, expect, it, vi } from "vitest";

import { showCaptureAlert } from "../client-alerts/client-alerts.js";
import { createInitialState } from "../client-state/client-state.js";
import { bindClientNetwork } from "./client-network.js";

class FakeWebSocket {
  static readonly OPEN = 1;

  readyState = FakeWebSocket.OPEN;
  readonly OPEN = FakeWebSocket.OPEN;
  private readonly listeners = new Map<string, Array<(event: any) => void>>();

  addEventListener(type: string, listener: (event: any) => void): void {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  emit(type: string, event: any): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

const createState = () =>
  ({
    ...createInitialState(),
    playerVisualStyles: new Map<string, unknown>()
  }) as any;

const createRuntimeStyleShowCaptureAlert =
  (state: any) =>
  (title: string, detail: string, tone: "success" | "error" | "warn" = "error", manpowerLoss?: number): void => {
    showCaptureAlert(state, title, detail, tone, manpowerLoss);
  };

// Every dependency below is required by bindClientNetwork's type but unused
// by the PLAYER_UPDATE branch under test — mirrors the fixture already used
// in client-network.integrity-pct-regression.test.ts.
const bind = (state: any, ws: FakeWebSocket) => {
  bindClientNetwork({
    state,
    ws: ws as unknown as WebSocket,
    wsUrl: "ws://localhost:3101/ws",
    keyFor: (x: number, y: number) => `${x},${y}`,
    renderHud: vi.fn(),
    setAuthStatus: vi.fn(),
    syncAuthOverlay: vi.fn(),
    authenticateSocket: vi.fn(async () => {}),
    pushFeed: vi.fn(),
    pushFeedEntry: vi.fn(),
    clearOptimisticTileState: vi.fn(),
    requestViewRefresh: vi.fn(),
    applyPendingSettlementsFromServer: vi.fn(),
    mergeIncomingTileDetail: vi.fn((_existing: unknown, incoming: unknown) => incoming),
    mergeServerTileWithOptimisticState: vi.fn((tile: unknown) => tile),
    markDockDiscovered: vi.fn(),
    centerOnOwnedTile: vi.fn(),
    authProfileNameEl: { value: "" },
    authProfileColorEl: { value: "" },
    defensibilityPctFromTE: vi.fn(() => 0),
    seedProfileSetupFields: vi.fn(),
    resetStrategicReplayState: vi.fn(),
    setWorldSeed: vi.fn(),
    clearRenderCaches: vi.fn(),
    buildMiniMapBase: vi.fn(),
    combatResolutionAlert: vi.fn(() => ({ title: "", detail: "", tone: "success" })),
    wasPredictedCombatAlreadyShown: vi.fn(() => false),
    showCaptureAlert: createRuntimeStyleShowCaptureAlert(state),
    requestSettlement: vi.fn(() => false),
    dropQueuedTargetKeyIfAbsent: vi.fn(),
    processActionQueue: vi.fn(() => false),
    clearSettlementProgressForTile: vi.fn(),
    settlementProgressForTile: vi.fn(() => false),
    terrainAt: vi.fn(() => "LAND"),
    requestAttackPreviewForTarget: vi.fn(),
    openSingleTileActionMenu: vi.fn(),
    isTileOwnedByAlly: vi.fn(() => false),
    explainActionFailure: vi.fn(),
    notifyInsufficientGoldForFrontierAction: vi.fn(),
    clearSettlementProgressByKey: vi.fn(),
    formatCooldownShort: vi.fn(() => "1s"),
    reconcileActionQueue: vi.fn(),
    playerNameForOwner: vi.fn(),
    applyOptimisticTileState: vi.fn()
  } as any);
};

const fakeElement = (): Record<string, unknown> => ({
  style: {},
  setAttribute: vi.fn(),
  appendChild: vi.fn(),
  addEventListener: vi.fn(),
  querySelector: vi.fn(() => null),
  focus: vi.fn()
});

/** Minimal DOM so any modal mounted on document.body is observable in node. */
const stubDocument = () => {
  const appendChild = vi.fn();
  vi.stubGlobal("document", {
    body: { appendChild },
    createElement: vi.fn(fakeElement),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  });
  return appendChild;
};

const eliminatedNotice = {
  id: "respawn-1",
  at: 1_000,
  reasonCode: "eliminated",
  title: "Empire fell",
  summary: "",
  detail: "",
  triggerEvent: "territory_lost",
  playerId: "player-1",
  playerName: "Player One",
  previousTerritoryTiles: 0,
  previousTerritoryStrength: 0,
  previousExposure: 0,
  wasEliminated: true,
  respawnPending: false,
  spawnTileKey: "12,34"
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PLAYER_UPDATE with zero income", () => {
  it("does not mount a guess-the-elimination modal once the season is live", () => {
    const appendChild = stubDocument();
    const state = createState();
    state.me = "player-1";
    state.needsSeasonJoin = false;
    state.seasonPending = false;
    const ws = new FakeWebSocket();
    bind(state, ws);

    ws.emit("message", { data: JSON.stringify({ type: "PLAYER_UPDATE", incomePerMinute: 0 }) });

    expect(appendChild).not.toHaveBeenCalled();
    expect(state.respawnOverlayOpen).toBe(false);
  });

  it("opens the empire-fell overlay when the server reports an elimination", () => {
    stubDocument();
    const state = createState();
    state.me = "player-1";
    const ws = new FakeWebSocket();
    bind(state, ws);

    ws.emit("message", {
      data: JSON.stringify({ type: "PLAYER_UPDATE", incomePerMinute: 0, respawnNotice: eliminatedNotice })
    });

    expect(state.respawnOverlayOpen).toBe(true);
    expect(state.respawnNotice?.reasonCode).toBe("eliminated");
  });
});
