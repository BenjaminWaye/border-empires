// @vitest-environment happy-dom
// Six-player playtest 2027-01-03 (pt-warlord, pt-predator): a camp struck the army beside it, lost and fell, and neither saw
// a victory. Replays pt-warlord's own messages.
import { REGIMENTS_MESSAGE_TYPE } from "@border-empires/shared";
import { expect, it, vi } from "vitest";
import { applyAttackAlertMessage } from "../client-attack-alert-message/client-attack-alert-message.js";
import { dismissBattleBanner, syncBattleBanner } from "../client-battle-banner/client-battle-banner.js";
import { battleWarnings, createBattleWarningStore, syncIncomingAttacks } from "../client-battle-warnings/client-battle-warnings.js";
import { pendingActionMarkers } from "../client-action-markers/client-action-markers.js";
import { musterCombatReports } from "../client-muster-combat-reports/client-muster-combat-reports.js";
import { applyRegimentsMessage } from "../client-regiments/client-regiments-state.js";
import { createInitialState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { handleTileDeltaBatchMessage, type TileDeltaBatchHandlerDeps } from "./client-tile-delta-batch-handler.js";

const keyFor = (x: number, y: number): string => `${x},${y}`;

// Six-player playtest 2027-01-05 (pt-predator): the page was stalled while the strike ran, so its warning was never counted.
it.each([["its warning was seen", true], ["the page missed its warning", false]])("a camp that struck the army and fell ends on the Victory banner when %s", (_case, warned) => {
  dismissBattleBanner();
  Object.assign(battleWarnings, createBattleWarningStore());
  vi.useFakeTimers({ now: 1_798_793_706_700 });
  document.body.innerHTML = '<div><div id="hud-v2-bar"></div></div>';
  applyRegimentsMessage({ type: REGIMENTS_MESSAGE_TYPE, enabled: true, serverNow: Date.now(), regiments: [] });
  const state = createInitialState();
  state.me = "pt-warlord";
  const regiments = [0, 1, 2].map((n) => ({ id: `r${n}`, homeX: 569, homeY: 143, size: 100, no: n + 1 }));
  const muster = { ownerId: "pt-warlord", amount: 300, regiments, keepRegiments: 3, mode: "MARCH", targetX: 556, targetY: 156, commitManpower: 90, updatedAt: Date.now() };
  state.tiles.set("556,155", { x: 556, y: 155, terrain: "LAND", ownerId: "pt-warlord", ownershipState: "FRONTIER", muster } as unknown as Tile);
  state.tiles.set("556,156", { x: 556, y: 156, terrain: "LAND", ownerId: "barbarian-1", ownershipState: "SETTLED" } as Tile);
  const deps: TileDeltaBatchHandlerDeps = {
    state, keyFor, mergeIncomingTileDetail: (existing, incoming) => ({ ...existing, ...incoming }), mergeServerTileWithOptimisticState: (tile) => tile,
    clearRenderCaches: vi.fn(), buildMiniMapBase: vi.fn(), frontierQueueDebug: vi.fn(), clearLateFrontierAck: vi.fn(),
    currentActionCanResolveFromFrontierOwnership: () => false, currentActionCanResolveFromPostCombatTileSync: () => false,
    resolveFrontierCapture: vi.fn(), openSingleTileActionMenu: vi.fn(), renderHud: vi.fn(), requestViewRefresh: vi.fn(), pushFeed: vi.fn()
  };
  applyAttackAlertMessage(
    { type: "ATTACK_ALERT", attackerId: "barbarian-1", attackerName: "Insurgents", x: 556, y: 155, fromX: 556, fromY: 156, resolvesAt: 1_798_793_723_681, winChance: 0.045 },
    { state, keyFor, appendFeedEntry: vi.fn() } as unknown as Parameters<typeof applyAttackAlertMessage>[1]
  );
  if (warned) syncIncomingAttacks(battleWarnings, state, Date.now());
  vi.setSystemTime(1_798_793_726_100);
  handleTileDeltaBatchMessage({
    type: "TILE_DELTA_BATCH",
    tiles: [
      { x: 556, y: 156, ownerId: "pt-warlord", ownershipState: "FRONTIER" },
      { x: 556, y: 155, terrain: "LAND", ownerId: "pt-warlord", ownershipState: "FRONTIER", musterJson: JSON.stringify(muster),
        combatJson: JSON.stringify({ attackerOwnerId: "barbarian-1", defenderOwnerId: "pt-warlord", attackerWon: false, presentation: "last-stand", originX: 556, originY: 156, at: 1_798_793_725_861 }) }
    ]
  }, deps);
  syncBattleBanner(document, true, Date.now());
  expect(document.getElementById("battle-banner")?.textContent).toContain("VictoryInsurgent camp taken");
  // The flag's own record says so too, and its march ends on the camp, not on "March: +19 tiles".
  expect(musterCombatReports(state, "556,155").map((r) => [r.title, r.won, r.coins])).toEqual([["Camp taken", true, 10]]);
  handleTileDeltaBatchMessage({
    type: "TILE_DELTA_BATCH",
    tiles: [{ x: 556, y: 155, terrain: "LAND", ownerId: "pt-warlord", ownershipState: "FRONTIER", musterJson: JSON.stringify({ ...muster, mode: "HOLD", awaitingOrders: { at: Date.now(), x: 556, y: 156 } }) }]
  }, deps);
  expect(pendingActionMarkers().find((m) => m.x === 556 && m.y === 156)?.label).toContain("Camp taken · +10 coin");
  vi.useRealTimers();
});
