import { flagArrivalText } from "./client-march-arrival/client-march-arrival.js";
import { stopRegionAttacks, stopRegionAttacksNearFlag } from "./client-region-attack/client-region-attack.js";
import { MUSTER_MARCH_MAX_DISTANCE_TILES, musterFlagCap } from "@border-empires/shared";
import { raiseFlagLabel, ownFlagCap } from "./client-regiments/client-regiments-flag-note.js";
import { expectMusterConfirmation } from "./client-action-feedback/client-muster-confirm.js";
import { clearAttackCommit } from "./client-attack-commit/client-attack-commit.js";
import type { ClientState } from "./client-state/client-state.js";
import type { SupplyTradeSheet } from "./client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import type { Tile, TileActionDef } from "./client-types.js";
import { isMusterUnlocked } from "./client-muster-unlock/client-muster-unlock-storage.js";
import { musterFightIsClaim, musterStatusText } from "./client-side-panel-html/client-side-panel-html.js";
import { armMusterMarchTargeting, cancelMarchAction, MARCH_CANCEL_ACTION_IDS, type MarchCancelActionId } from "./client-muster-march-targeting.js";
import { announceDiscoveryTipForState } from "./client-onboarding-ui-gate/client-onboarding-ui-overlays.js";
import { musterFillCeiling, predictedMusterAmount } from "./client-muster-prediction/client-muster-prediction.js";
import { musterSiegeReason, ownTileSiegeAt } from "./client-muster-siege/client-muster-siege.js";
import type { MusterOrdersSheetOptions } from "./client-muster-orders/client-muster-orders-sheet.js";
import { openMusterOrders } from "./client-muster-orders/client-muster-orders-flow.js";
import { flagOrderName } from "./client-muster-orders/client-muster-order-name.js";
import { canRaiseMusterFlagOn } from "./client-muster-allied-ground/client-muster-allied-ground.js";
import { confirmFirstMusterStage } from "./client-muster-stage-confirm/client-muster-stage-confirm.js";
import type { BreakPactSheetOptions } from "./client-break-pact-sheet/client-break-pact-sheet.js";
import { EXPOSED_FLAG_SHORT, exposedFlagNote, landIsExposed } from "./client-regiments/client-regiments-flag-exposed.js";
import { emptyFlagNote } from "./client-regiments/client-regiments-empty-flag.js";
import { flagRegimentsDisband } from "./client-regiments/client-regiments-on-flag.js";
import { healingNote, regimentCountText, regimentFlagStatus } from "./client-regiments/client-regiments-flag-text.js";
import { REGIMENT_FLAG_ACTION_IDS, STEADY_REGIMENT_ROWS, dispatchRegimentFlagAction, regimentFlagActions, regimentsOnTheWayNote } from "./client-regiments/client-regiments-flag-actions.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments/client-regiments-flag-note.js";
import { musterDisbandCostText, musterDisbandDetailText, musterDisbandRefund } from "./client-muster-disband-refund/client-muster-disband-refund.js";

type MusterSizeState = Pick<ClientState, "me" | "manpowerCap" | "manpower" | "musterAmountRateByTile">;

/** A flag's staged manpower (predicted between server syncs) and its cap; undefined when the tile has no flag. */
export const musterStagedAndCap = (tile: Tile, state: MusterSizeState): { staged: number; cap: number } | undefined => {
  const muster = tile.muster;
  if (!muster) return undefined;
  const cap = Math.floor(ownFlagCap(state.manpowerCap, muster.capLevel));
  const fillsTo = musterFillCeiling(muster, cap);
  const staged = Math.floor(predictedMusterAmount(state.musterAmountRateByTile, `${tile.x},${tile.y}`, tile, state.me, fillsTo, state.manpower));
  return { staged, cap };
};

/** Why no more flags can be raised, before the confirm sheet rather than after it (fast playtest run 3, pt-predator). */
const flagsFullReason = (state: Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "musterFlagLimit">>): string | undefined => {
  if (state.musterFlagLimit === undefined) return undefined;
  let flags = 0;
  for (const tile of state.tiles.values()) if (tile.muster?.ownerId === state.me) flags += 1;
  return flags >= state.musterFlagLimit ? `Muster flags full (${flags}/${state.musterFlagLimit})` : undefined;
};

type FlagStatusState = Pick<ClientState, "me" | "tiles"> & Partial<Pick<ClientState, "serverReach" | "manpower" | "dockPairs" | "activeAetherBridges">>;

/**
 * What a flag is doing right now -- see musterStatusText's doc comment for each mode+status combination.
 * `rosterShown`: the Flag menu draws the regiments on their way (client-regiments-roster.ts), so the text leaves them out.
 */
export const musterFlagStatus = (tile: Tile, state: FlagStatusState, staged: number, rosterShown = false): string => {
  const muster = tile.muster;
  if (!muster) return "";
  const status = musterStatusText({
    mode: muster.mode,
    amount: staged,
    x: tile.x,
    y: tile.y,
    targetX: muster.targetX,
    targetY: muster.targetY,
    inFlight: muster.inFlight,
    inFlightCount: muster.inFlightCount,
    nextActionAt: muster.nextActionAt,
    regroupUntil: muster.regroupUntil,
    fightX: muster.fightX,
    fightY: muster.fightY,
    fightClaim: musterFightIsClaim(muster, state.me, (x, y) => state.tiles.get(`${x},${y}`)),
    noTargetInRange: muster.noTargetInRange,
    insufficientManpower: muster.insufficientManpower,
    unfundableTarget: muster.unfundableTarget,
    regimentWait: muster.regimentWait,
    regiments: muster.regiments,
    arrival: muster.ownerId === state.me ? flagArrivalText(state, { x: tile.x, y: tile.y, mode: muster.mode, targetX: muster.targetX, targetY: muster.targetY, regiments: muster.regiments, regroupUntil: muster.regroupUntil }) : undefined,
    focus: muster.focus,
    spendCap: muster.spendCap,
    marchStopped: muster.marchStopped,
    awaitingOrders: muster.awaitingOrders,
    clearing: muster.clearing
  });
  if (muster.ownerId !== state.me || !flagsFillFromRegimentsOnly()) return status;
  const onTheWay = regimentsOnTheWayNote(tile);
  const note = onTheWay ? (rosterShown ? "" : onTheWay) : emptyFlagNote({ x: tile.x, y: tile.y, amount: muster.amount });
  const healing = healingNote(muster, state.serverReach?.has(`${tile.x},${tile.y}`), state.manpower);
  return regimentFlagStatus(status, muster.regiments, [healing, note, exposedFlagNote(state, tile)].filter(Boolean).join(" "));
};

export { musterOrderName } from "./client-muster-orders/client-muster-order-name.js";

/** An ally's flag raised on your land: you may send it home (its troops return to that ally). */
const allyFlagSendHomeAction = (tile: Tile): TileActionDef => ({
  id: "muster_clear",
  label: "Send Flag Home",
  detail: `Gives the ally back ${Math.floor(tile.muster?.amount ?? 0)} manpower.`,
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
  > & Partial<Pick<ClientState, "allies" | "musterFlagLimit" | "launchFlagOrders">>,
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
    const full = flagsFullReason(state);
    // No muster flag — offer to set one in HOLD mode.
    out.push({
      id: "muster_hold",
      label: raiseFlagLabel(),
      detail: Number.isFinite(ownFlagCap(state.manpowerCap, 0))
        ? `Gathers up to ${Math.floor(musterFlagCap(state.manpowerCap, 0))} manpower to attack with.`
        : "Raise a flag here, then send regiments to it.",
      ...(full ? { disabled: true, disabledReason: full } : { ...avail(), ...(landIsExposed(state, tile) ? { cost: EXPOSED_FLAG_SHORT } : {}) })
    });
  } else {
    const { staged, cap } = musterStagedAndCap(tile, state) ?? { staged: 0, cap: 0 };
    // Live auto-fire status (traveling/fighting/cooldown), synced from the server.
    const status = musterFlagStatus(tile, state, staged, true);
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
    // With regiments on, the flag fills only from them: call waiting ones, or train more nearby. The rows
    // that are always there keep one order, and those that come and go stand below them: an empty flag led with Train,
    // so a regiment arriving put Train under a thumb on its way to Attack (round 19, pt-predator, three times).
    const regimentRows = regimentFlagActions(tile, state);
    out.push({
      id: "muster_march",
      label: muster.mode === "MARCH" ? "Change Target…" : "Attack…",
      detail: muster.mode === "MARCH"
        ? `${status ? `${status} · tap` : "Tap"} or drag to change target`
        : `Pick a target within ${MUSTER_MARCH_MAX_DISTANCE_TILES} tiles.`,
      flagMenu: true,
      ...siegeLock()
    });
    out.push({
      id: "muster_orders",
      label: "Orders",
      cost: flagOrderName(state, tile),
      detail: Number.isFinite(cap) ? `${status} (${staged}/${cap} staged)` : status,
      flagMenu: true,
      ...avail()
    });
    out.push(...regimentRows.filter((row) => STEADY_REGIMENT_ROWS.has(row.id)));
    // The server caps the refund at the pool's ceiling (creditManpower), so say what actually comes back.
    const refund = musterDisbandRefund(staged, state.manpower, state.manpowerCap);
    const sendsHome = flagRegimentsDisband(tile.muster?.regiments, staged);
    const disband: TileActionDef = {
      id: "muster_clear",
      // "I thought it would dissolve my regiments" (six-player playtest 2027-01-01, pt-oldphone).
      label: sendsHome ? "Send All Home" : "Disband Flag",
      cost: sendsHome?.cost ?? musterDisbandCostText(staged, refund),
      detail: sendsHome?.detail ?? musterDisbandDetailText(staged, refund),
      flagMenu: true,
      ...siegeLock()
    };
    // Without regiments it stays last, as it was.
    if (regimentRows.length > 0) out.push(disband);
    out.push(...regimentRows.filter((row) => !STEADY_REGIMENT_ROWS.has(row.id)));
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
        detail: `Cap ${cap} → ${nextCap} manpower.`,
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
        detail: `Stop waiting to attack ${targets}.`,
        flagMenu: true,
        ...avail()
      });
    }
    if (regimentRows.length === 0) out.push(disband);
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
/** Flag actions pressed several times in a row keep the menu open (it re-renders in place): Grow Flag, and the regiment rows. */
export const keepsFlagMenuOpen = (actionId: string): boolean => actionId === "muster_expand_cap" || REGIMENT_FLAG_ACTION_IDS.has(actionId);

export const dispatchMusterTileAction = (actionId: string, tile: Tile, deps: MusterTileActionDeps): boolean => {
  const { x, y } = tile;
  const announceFirstMuster = (): void => {
    // A flag of regiments opens on its own Train and Call rows; the tip came after the army had marched (playtest 2027-01-07, pt-oldphone).
    if (deps.state.discoveryTipQueue && !flagsFillFromRegimentsOnly()) announceDiscoveryTipForState(deps.state, "FIRST_MUSTER", deps.renderHud, { x, y });
  };
  if (actionId === "muster_hold") {
    const stage = (): void => {
      const sent = deps.sendGameMessage({ type: "SET_MUSTER", x, y, mode: "HOLD" });
      // A new flag says "Flag raised" once the server's tile shows it (client-muster-confirm.ts).
      if (sent && !tile.muster) expectMusterConfirmation(`${x},${y}`, "raise", tile, deps.state.me);
      announceFirstMuster();
    };
    // "Set Hold" on an existing flag shares this id and stays instant; only
    // raising a new flag gets the first-time explainer.
    if (tile.muster) stage();
    else confirmFirstMusterStage({ authEmail: deps.state.authEmail, flagCap: Math.floor(musterFlagCap(deps.state.manpowerCap, 0)), x, y, exposed: landIsExposed(deps.state, deps.state.tiles.get(`${x},${y}`) ?? { x, y }), proceed: stage, ...(deps.showStageMusterSheet ? { show: deps.showStageMusterSheet } : {}) });
    return true;
  }
  if (actionId === "muster_orders") {
    // The Orders panel, which marks the picked order's targets on the map as you pick (client-muster-orders-flow.ts).
    openMusterOrders(tile, x, y, {
      state: deps.state,
      sendGameMessage: deps.sendGameMessage,
      pushFeed: deps.pushFeed,
      status: musterFlagStatus(tile, deps.state, musterStagedAndCap(tile, deps.state)?.staged ?? 0) || regimentCountText(tile.muster?.regiments),
      flagCap: musterStagedAndCap(tile, deps.state)?.cap,
      onAttackOrderSent: announceFirstMuster,
      showSupplyTradeSheet: deps.showSupplyTradeSheet,
      showOrdersSheet: deps.showOrdersSheet,
      renderHud: deps.renderHud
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
    if (deps.sendGameMessage({ type: "CLEAR_MUSTER", x, y })) {
      stopRegionAttacksNearFlag(deps.state, x, y);
      expectMusterConfirmation(`${x},${y}`, "clear", tile, deps.state.me);
    }
    return true;
  }
  if (dispatchRegimentFlagAction(actionId, tile, deps)) return true;
  if (actionId === "muster_expand_cap") {
    deps.sendGameMessage({ type: "UPGRADE_MUSTER_CAP", x, y });
    return true;
  }
  if (actionId === "muster_cancel_queued_attack") {
    const flagKey = `${x},${y}`;
    const before = deps.state.pendingMusterAttacks.length;
    if (before > 0) stopRegionAttacks(deps.state);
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
