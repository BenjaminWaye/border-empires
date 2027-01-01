import { confirmProtectionEnd } from "./client-newcomer-protection/client-newcomer-protection-confirm.js";
import { supplyTradeAttackWarningText, type SupplyWarningState } from "./client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { confirmSupplyTradeEnd, type SupplyTradeSheet } from "./client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import { musterMarchDistanceTiles, musterMarchTooFarAdvice } from "@border-empires/shared";
import { showArrowGestureConfirmSheet } from "./client-arrow-gesture-confirm-sheet.js";
import { armyAt } from "./client-march-follow/client-march-card-army.js";
import type { ArrowGesturePoint } from "./client-arrow-gesture-confirm-payload.js";
import type { ClientState } from "./client-state/client-state.js";
import type { FeedSeverity, FeedType } from "./client-types.js";

// F-revision (docs/replenishment-update-plan.md, "the hold-drag gesture is
// replaced by click-to-target"): the confirm seam for an armed March-To
// click. Called once a legal target tile has been clicked (not dragged --
// client-muster-march-targeting.ts's handleMusterMarchTargetClick), this
// draws the static arrow (state.arrowGesture, origin/target now fixed --
// client-map-3d-arrow-overlay.ts / the 2D equivalent read it the same way
// they did for the old live drag) and opens the confirm sheet, which is
// what actually sends SET_MUSTER on "Go" -- see that module.

export type ArrowGestureConfirmDeps = {
  pushFeed: (msg: string, type?: FeedType, severity?: FeedSeverity) => void;
  sendGameMessage: (payload: unknown) => boolean;
  renderHud: () => void;
  keyFor: (x: number, y: number) => string;
  /** Test seam for the supply-trade confirm; defaults to the break-pact sheet. */
  showSupplyTradeSheet?: SupplyTradeSheet;
};

/**
 * Called once per armed March-To target click. Opens the confirm sheet; the
 * sheet itself sends SET_MUSTER and clears state.pendingArrowGestureConfirm
 * / state.arrowGesture on "Go" or cancel.
 */
export const handleArrowGestureConfirm = (
  state: Pick<ClientState, "tiles" | "manpowerCap" | "pendingArrowGestureConfirm" | "arrowGesture" | "me" | "winChancePaint" | "attackPreviewCacheByKey" | "captureAlert" | "expandPriceAnchors" | "expandDistanceCostMult"> &
    SupplyWarningState,
  origin: ArrowGesturePoint,
  target: ArrowGesturePoint,
  deps: ArrowGestureConfirmDeps,
  // March Attack from New Flag: "Go" raises the flag, so the sheet must not
  // be dismissed for the origin having none (arrowGestureConfirmInvalidated…).
  options: { newFlag?: boolean } = {}
): void => {
  // Over the march cap: advise raising a flag closer instead of opening a
  // sheet whose "Go" the server would refuse. Warn tone so it reaches the
  // alert card (the feed alone is admin-only); it is advice, not an error.
  const tooFarAdvice = musterMarchTooFarAdvice(musterMarchDistanceTiles(origin.x, origin.y, target.x, target.y));
  if (tooFarAdvice) {
    deps.pushFeed(tooFarAdvice, "combat", "warn");
    return;
  }
  // The march ends in an ATTACK on the target's owner: a trade partner gets
  // the "End supply trades?" confirm before the effort sheet opens.
  const targetOwner = state.tiles.get(deps.keyFor(target.x, target.y))?.ownerId;
  const openSheet = (): void => {
    // Its own copy: the card's start moves along with the army (client-march-card-army.ts).
    const from = { x: origin.x, y: origin.y };
    const army = options.newFlag ? undefined : armyAt(state, from);
    state.pendingArrowGestureConfirm = { origin: from, target, ...(options.newFlag ? { newFlag: true } : {}), ...(army ? { army } : {}) };
    state.arrowGesture = { origin: from, target };
    showArrowGestureConfirmSheet(state, from, target, deps.keyFor, {
      sendGameMessage: deps.sendGameMessage,
      // Asked last, with the odds seen: asked first, it had to be answered blind (playtest 2026-12-31, pt-grandparent).
      confirmGo: (go) => confirmProtectionEnd(state, [targetOwner], "March", go, deps.showSupplyTradeSheet),
      pushFeed: deps.pushFeed,
      renderHud: deps.renderHud
    });
  };
  confirmSupplyTradeEnd(supplyTradeAttackWarningText(state, targetOwner), "March", openSheet, deps.showSupplyTradeSheet);
};
