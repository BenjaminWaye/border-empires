import { MUSTER_MARCH_MAX_DISTANCE_TILES, musterFlagCap } from "@border-empires/shared";
import { clearAttackCommit } from "./client-attack-commit/client-attack-commit.js";
import type { ClientState } from "./client-state/client-state.js";
import { advanceSupplyTradeNote } from "./client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { advanceSupplyTradeWarning, confirmSupplyTradeEnd, type SupplyTradeSheet } from "./client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import type { Tile, TileActionDef } from "./client-types.js";
import { isMusterUnlocked } from "./client-muster-unlock/client-muster-unlock-storage.js";
import { musterFightIsClaim, musterStatusText } from "./client-side-panel-html/client-side-panel-html.js";
import { armMusterMarchTargeting, cancelMarchAction, MARCH_CANCEL_ACTION_IDS, type MarchCancelActionId } from "./client-muster-march-targeting.js";
import { announceDiscoveryTipForState } from "./client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { musterFillCeiling, predictedMusterAmount } from "./client-muster-prediction/client-muster-prediction.js";
import { musterSiegeReason, ownTileSiegeAt } from "./client-muster-siege/client-muster-siege.js";
import { showMusterOrdersSheet, type MusterOrdersSheetOptions } from "./client-muster-orders/client-muster-orders-sheet.js";
import { musterOrderName } from "./client-muster-orders/client-muster-order-name.js";
import { sendMusterOrders } from "./client-muster-orders/client-muster-orders-send.js";
import { housesInFlagReach } from "./client-muster-orders/client-muster-order-houses.js";
import { ORDER_PREVIEW_AFTER_SET_MS, orderPreviewTiles, setOrderPreview } from "./client-muster-orders/client-muster-order-preview.js";
import { canRaiseMusterFlagOn } from "./client-muster-allied-ground/client-muster-allied-ground.js";
import { confirmFirstMusterStage } from "./client-muster-stage-confirm/client-muster-stage-confirm.js";
import type { BreakPactSheetOptions } from "./client-break-pact-sheet/client-break-pact-sheet.js";

type MusterSizeState = Pick<ClientState, "me" | "manpowerCap" | "manpower" | "musterAmountRateByTile">;

/** A flag's staged manpower (predicted between server syncs) and its cap; undefined when the tile has no flag. */
export const musterStagedAndCap = (tile: Tile, state: MusterSizeState): { staged: number; cap: number } | undefined => {
  const muster = tile.muster;
  if (!muster) return undefined;
  const cap = Math.floor(musterFlagCap(state.manpowerCap, muster.capLevel));
  const fillsTo = musterFillCeiling(muster, cap);
  const staged = Math.floor(predictedMusterAmount(state.musterAmountRateByTile, `${tile.x},${tile.y}`, tile, state.me, fillsTo, state.manpower));
  return { staged, cap };
};

type FlagStatusState = Pick<ClientState, "me" | "tiles">;

/** What a flag is doing right now -- see musterStatusText's doc comment for each mode+status combination. */
export const musterFlagStatus = (tile: Tile, state: FlagStatusState, staged: number): string => {
  const muster = tile.muster;
  if (!muster) return "";
  return musterStatusText({
    mode: muster.mode,
    amount: staged,
    x: tile.x,
    y: tile.y,
    targetX: muster.targetX,
    targetY: muster.targetY,
    inFlight: muster.inFlight,
    inFlightCount: muster.inFlightCount,
    nextActionAt: muster.nextActionAt,
    fightX: muster.fightX,
    fightY: muster.fightY,
    fightClaim: musterFightIsClaim(muster, state.me, (x, y) => state.tiles.get(`${x},${y}`)),
    noTargetInRange: muster.noTargetInRange,
    insufficientManpower: muster.insufficientManpower,
    unfundableTarget: muster.unfundableTarget,
    focus: muster.focus,
    spendCap: muster.spendCap,
    clearing: muster.clearing
  });
};

export { musterOrderName } from "./client-muster-orders/client-muster-order-name.js";

/** An ally's flag raised on your land: you may send it home (its troops return to that ally). */
const allyFlagSendHomeAction = (tile: Tile): TileActionDef => ({
  id: "muster_clear",
  label: "Send Flag Home",
  detail: `Return this ally's ${Math.floor(tile.muster?.amount ?? 0)} staged manpower to them and remove their flag from your land.`,
  disabled: false
});

// Inline to avoid circular dependency with client-tile-action-logic.ts
// (which imports buildMusterActions from here).
const avail = (): Pick<TileActionDef, "disabled" | "disabledReason" | "cost"> =>
  ({ disabled: false });

/**
 * Muster tile-menu actions: shown on owned land tiles (and an ally's land
 * connected to yours), gated on ownership,
 * the current muster state, and having met an enemy (rival empire or
 * barbarians) at least once THIS SEASON
 * (see client-muster-unlock-storage.ts) — an existing HOLD/ADVANCE flag
 * still shows its clear action even if reached before an unlock, so a
 * player is never left unable to reclaim staged manpower.
 */
export const buildMusterActions = (
  tile: Tile,
  state: Pick<
    ClientState,
    | "me" | "authEmail" | "manpowerCap" | "manpower" | "musterAmountRateByTile" | "bridgeDebugSeasonId" | "incomingAttacksByTile" | "tiles"
    | "pendingMusterAttacks" | "dockPairs" | "musterTransitByCommand" | "activeAetherBridges"
  > & Partial<Pick<ClientState, "allies">>,
  nowMs = Date.now()
): TileActionDef[] => {
  // Your land, or an ally's land connected to yours. Your own flag shows its
  // controls wherever it stands; an ally's flag on your land can be sent home.
  if (tile.muster && tile.muster.ownerId !== state.me) return tile.ownerId === state.me ? [allyFlagSendHomeAction(tile)] : [];
  if (!tile.muster && !canRaiseMusterFlagOn(state, tile)) return [];
  if (!tile.muster && !isMusterUnlocked(state.authEmail, state.bridgeDebugSeasonId)) return [];

  const out: TileActionDef[] = [];
  const muster = tile.muster;

  if (!muster) {
    // No muster flag — offer to set one in HOLD mode.
    out.push({
      id: "muster_hold",
      label: "Stage Muster",
      detail: `Accumulate up to ${Math.floor(musterFlagCap(state.manpowerCap, 0))} manpower on this tile. Then pick a target with Attack…, or give it Orders.`,
      ...avail()
    });
  } else {
    const { staged, cap } = musterStagedAndCap(tile, state) ?? { staged: 0, cap: 0 };
    // Live auto-fire status (traveling/fighting/cooldown), synced from the server.
    const status = musterFlagStatus(tile, state, staged);
    // An enemy attack on this flag's tile pins its troops until the fight
    // resolves (the server refuses these with MUSTER_UNDER_SIEGE): no
    // advancing or marching out, and no clearing the flag to pull the troops
    // back before the tile falls. Hold, Cancel March and Expand Capacity stay
    // open -- none of them moves troops off the tile.
    const siege = ownTileSiegeAt(state, tile.x, tile.y, nowMs);
    const siegeLock = (): Pick<TileActionDef, "disabled" | "disabledReason" | "cost"> =>
      siege ? { disabled: true, disabledReason: musterSiegeReason(siege, nowMs) } : avail();
    // Your flag's controls, gathered behind the HUD v2 bar's Flag button (flagMenu): attack a target,
    // change its standing orders, cancel a queued attack, disband it. Set Hold / Set Advance / Cancel
    // March moved into Orders (client-muster-orders/), and the Attack commitment tab's effort is chosen
    // on each attack instead.
    out.push({
      id: "muster_march",
      label: muster.mode === "MARCH" ? "Change Target…" : "Attack…",
      detail: muster.mode === "MARCH"
        ? `${status} · tap a new tile to march to, or drag the march target on the map.`
        : `Pick a target tile (up to ${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles away) for this flag to fight toward.`,
      flagMenu: true,
      ...siegeLock()
    });
    out.push({
      id: "muster_orders",
      label: "Orders",
      cost: musterOrderName(muster.mode, muster.focus),
      detail: `${status} (${staged}/${cap} staged)`,
      flagMenu: true,
      ...avail()
    });
    // Grow Flag (Expand Capacity) only while a flag without standing orders (plain Clear nearby, or a
    // march) is skipping a target it can't hold: a flag on orders grows itself to fit its target
    // (apps/simulation/src/runtime-muster-tick/muster-auto-grow.ts) up to its spending limit, and a
    // flag held back by its spending limit gains nothing from a bigger cap (raise the limit in Orders).
    const nextCap = Math.floor(musterFlagCap(state.manpowerCap, (muster.capLevel ?? 0) + 1));
    if (!muster.focus && !(muster.mode !== "MARCH" && muster.spendCap) && muster.unfundableTarget && nextCap > cap && muster.unfundableTarget.required <= state.manpowerCap) {
      out.push({
        id: "muster_expand_cap",
        label: "Grow Flag",
        cost: `Holds ${nextCap} MP`,
        detail: `Raise this flag's cap from ${cap} to ${nextCap} manpower so it can afford the target it is skipping.`,
        flagMenu: true,
        ...avail()
      });
    }
    // A manual attack parked on this flag shows only as the badge over it
    // (client-muster-flag-badge.ts) -- no banner with a Cancel button any
    // more, and touch players have no Esc -- so cancelling lives here.
    const queued = state.pendingMusterAttacks.filter((entry) => entry.musterTileKey === `${tile.x},${tile.y}`);
    if (queued.length > 0) {
      const targets = queued.map((entry) => `(${entry.targetX}, ${entry.targetY})`).join(", ");
      out.push({
        id: "muster_cancel_queued_attack",
        label: queued.length === 1 ? `Cancel Attack on ${targets}` : `Cancel ${queued.length} Queued Attacks`,
        detail: `Stop waiting to attack ${targets}. Manpower already staged stays on this flag.`,
        flagMenu: true,
        ...avail()
      });
    }
    out.push({
      id: "muster_clear",
      label: "Disband Flag",
      cost: `Returns ${staged} MP`,
      detail: `Return ${staged} manpower to your pool and remove the flag.`,
      flagMenu: true,
      ...siegeLock()
    });
  }

  return out;
};

export type MusterTileActionDeps = {
  state: ClientState;
  sendGameMessage: (payload: unknown) => boolean;
  pushFeed: (msg: string, type?: string, severity?: string) => void;
  renderHud: () => void;
  /** Test seam for the supply-trade confirm; defaults to the break-pact sheet. */
  showSupplyTradeSheet?: SupplyTradeSheet;
  /** Test seam for the first-time Stage Muster confirm; defaults to the break-pact sheet. */
  showStageMusterSheet?: (options: BreakPactSheetOptions) => boolean;
  /** Test seam for the Orders sheet; defaults to client-muster-orders-sheet.ts. */
  showOrdersSheet?: (options: MusterOrdersSheetOptions) => boolean;
};

/**
 * Dispatches a muster_* tile-menu action to its command — extracted out of
 * client-action-flow.ts (which is already over the file-line cap) so new
 * muster actions land here instead of growing that file. Returns true when
 * actionId was a muster action (handled or not applicable to send), false
 * otherwise so the caller can fall through to its other action handling.
 *
 * `tile` is the selected tile (not just its x/y) because the
 * muster_march_cancel(_2/_3) ids don't always mean "cancel this tile's own
 * march" — cancelMarchAction resolves which origin flag actionId's slot
 * actually refers to (see MARCH_CANCEL_ACTION_IDS / appendMarchCancelAction),
 * which can be a different flag entirely when this tile is only a march
 * *destination*, not itself marching.
 */
export const dispatchMusterTileAction = (actionId: string, tile: Tile, deps: MusterTileActionDeps): boolean => {
  const { x, y } = tile;
  const announceFirstMuster = (): void => {
    if (deps.state.discoveryTipQueue) announceDiscoveryTipForState(deps.state, "FIRST_MUSTER", deps.renderHud, { x, y });
  };
  if (actionId === "muster_hold") {
    const stage = (): void => {
      deps.sendGameMessage({ type: "SET_MUSTER", x, y, mode: "HOLD" });
      announceFirstMuster();
    };
    // "Set Hold" on an existing flag shares this id and stays instant; only
    // raising a new flag gets the first-time explainer.
    if (tile.muster) stage();
    else confirmFirstMusterStage({ authEmail: deps.state.authEmail, flagCap: Math.floor(musterFlagCap(deps.state.manpowerCap, 0)), x, y, proceed: stage, ...(deps.showStageMusterSheet ? { show: deps.showStageMusterSheet } : {}) });
    return true;
  }
  if (actionId === "muster_orders") {
    const muster = tile.muster;
    if (!muster) return true;
    const staged = musterStagedAndCap(tile, deps.state)?.staged ?? 0;
    const now = Date.now();
    const siege = ownTileSiegeAt(deps.state, x, y, now);
    const houses = housesInFlagReach(deps.state, x, y, now);
    (deps.showOrdersSheet ?? showMusterOrdersSheet)({
      x,
      y,
      mode: muster.mode,
      status: musterFlagStatus(tile, deps.state, staged),
      siegeReason: siege ? musterSiegeReason(siege, now) : undefined,
      attackNote: advanceSupplyTradeNote(deps.state),
      focus: muster.focus,
      focusOwnerId: muster.focusOwnerId,
      houses,
      flagCap: musterStagedAndCap(tile, deps.state)?.cap,
      spendCap: muster.spendCap,
      commitManpower: muster.commitManpower,
      // Ring what the picked order goes after on the map, in both renderers (client-muster-order-preview.ts).
      onPreview: (order, houseId) => setOrderPreview(deps.state, orderPreviewTiles(deps.state, x, y, order, houseId)),
      onConfirm: (choice) => {
        // The sheet may have sat open while the flag was disbanded or lost: SET_MUSTER on a bare tile would
        // stage a new flag, so act only on a flag of ours still there.
        const current = deps.state.tiles.get(`${x},${y}`)?.muster;
        if (!current || current.ownerId !== deps.state.me) {
          deps.pushFeed(`The flag at (${x}, ${y}) is gone`, "combat", "warn");
          return;
        }
        // Keep the rings a few seconds after the sheet closes, so the map shows what the flag will do.
        setOrderPreview(deps.state, orderPreviewTiles(deps.state, x, y, choice.order, choice.houseId), Date.now() + ORDER_PREVIEW_AFTER_SET_MS);
        sendMusterOrders(choice, x, y, houses, {
          sendGameMessage: deps.sendGameMessage,
          pushFeed: deps.pushFeed,
          // Attacking orders end supply trades with anyone in the flag's reach: confirm that first.
          confirmAttack: (proceed) => confirmSupplyTradeEnd(advanceSupplyTradeWarning(deps.state, x, y), "Advance", proceed, deps.showSupplyTradeSheet),
          onAttackOrderSent: announceFirstMuster
        });
      }
    });
    return true;
  }
  if (actionId === "muster_march") {
    armMusterMarchTargeting(deps.state, x, y, { pushFeed: deps.pushFeed });
    return true;
  }
  if ((MARCH_CANCEL_ACTION_IDS as readonly string[]).includes(actionId)) {
    cancelMarchAction(deps.state, tile, actionId as MarchCancelActionId, { sendGameMessage: deps.sendGameMessage, pushFeed: deps.pushFeed });
    return true;
  }
  if (actionId === "muster_clear") {
    deps.sendGameMessage({ type: "CLEAR_MUSTER", x, y });
    return true;
  }
  if (actionId === "muster_expand_cap") {
    deps.sendGameMessage({ type: "UPGRADE_MUSTER_CAP", x, y });
    return true;
  }
  if (actionId === "muster_cancel_queued_attack") {
    const flagKey = `${x},${y}`;
    const before = deps.state.pendingMusterAttacks.length;
    // Drop each cancelled target's recorded effort too, or a later attack on
    // the same tile would silently re-send it (attackWireMessage).
    for (const entry of deps.state.pendingMusterAttacks) if (entry.musterTileKey === flagKey) clearAttackCommit(deps.state, entry.targetX, entry.targetY);
    deps.state.pendingMusterAttacks = deps.state.pendingMusterAttacks.filter((entry) => entry.musterTileKey !== flagKey);
    // processPendingMusterAttacks only unwatches when it empties the list
    // itself, and it doesn't run at all once the list is empty.
    if (before > 0 && deps.state.pendingMusterAttacks.length === 0) deps.sendGameMessage({ type: "UNWATCH_MUSTER" });
    deps.pushFeed(`Queued attack from (${x}, ${y}) cancelled`, "combat", "info");
    deps.renderHud();
    return true;
  }
  return false;
};
