// Regression: a zero-income PLAYER_UPDATE used to pop a "Maybe your empire is
// in ruins" modal (z-index 9999, reload-to-respawn button) on top of the real
// screen. Losing the last AFC zeroes income and the server sends
// afcRecovery.requiredSince in the same live PLAYER_UPDATE
// (runtime-player-state-update.ts), which opens "Your last AFC has been lost".
// The guess-modal was removed; this pins both halves.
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

  it("opens the AFC recovery screen, and nothing else, when the last AFC is lost", () => {
    const appendChild = stubDocument();
    const state = createState();
    state.me = "player-1";
    const ws = new FakeWebSocket();
    bind(state, ws);

    ws.emit("message", {
      data: JSON.stringify({ type: "PLAYER_UPDATE", incomePerMinute: 0, afcRecovery: { globalLosses: 1, requiredSince: 1_000 } })
    });

    expect(state.afcRecoveryPopupOpen).toBe(true);
    expect(state.afcRecovery?.requiredSince).toBe(1_000);
    expect(appendChild).not.toHaveBeenCalled();
  });

  // Regression (review of #3114): losing the last tile mid-session leaves hasOwnedTileInCache true (it only
  // resets at INIT), so the "Your empire fell" + Redeploy panel reads the server's live landless flag instead.
  it("records the server's landless flag even while the tile cache still holds an owned tile", () => {
    stubDocument();
    const state = createState();
    state.me = "player-1";
    state.hasOwnedTileInCache = true;
    const ws = new FakeWebSocket();
    bind(state, ws);

    ws.emit("message", { data: JSON.stringify({ type: "PLAYER_UPDATE", incomePerMinute: 0, landless: true }) });
    expect(state.houseLandless).toBe(true);
    ws.emit("message", { data: JSON.stringify({ type: "PLAYER_UPDATE", landless: false }) });
    expect(state.houseLandless).toBe(false);
  });
});
