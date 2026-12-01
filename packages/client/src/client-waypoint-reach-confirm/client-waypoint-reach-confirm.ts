// Expand To asks before it ends outside reach. The "Beyond Your Reach" tip (OUT_OF_REACH_EXPAND) only fired after
// the order was sent, so players spent manpower on land no town or Relay Beacon can garrison. Same sheet as the
// attack confirm (client-waypoint-attack-confirm.ts).
import { settleIgnoresReach, type SettleReachExemptionTile } from "@border-empires/shared";
import { showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";

/**
 * True when an Expand To to (x, y) ends on land the player can't garrison: outside reach, and not a tile that is
 * garrisoned without reach (towns, docks, captured buildings -- settleIgnoresReach). Same test as the post-send tip.
 */
export const waypointEndsOutsideReach = (
  target: { x: number; y: number },
  tile: SettleReachExemptionTile | undefined,
  isInReach: (x: number, y: number) => boolean
): boolean => !isInReach(target.x, target.y) && !settleIgnoresReach(tile ?? {});

export const OUTSIDE_REACH_CONFIRM: Omit<BreakPactSheetOptions, "onConfirm"> = {
  title: "Ends outside your reach",
  subtitle: "Can't garrison it.",
  consequences: ["Lost if its supply route is cut."],
  confirmLabel: "Expand anyway"
};

/**
 * Runs `proceed` straight away when the target is in reach; otherwise asks first and runs it on confirm. Cancel
 * sends nothing. Proceeds when no sheet can be shown (no DOM), so the action never silently does nothing.
 */
export const confirmWaypointReach = (
  outsideReach: boolean,
  proceed: () => void,
  show: (options: BreakPactSheetOptions) => boolean = showBreakPactSheet
): void => {
  if (!outsideReach) return proceed();
  if (!show({ ...OUTSIDE_REACH_CONFIRM, onConfirm: proceed })) proceed();
};
