// Launch Attack on an empire you have a truce or alliance with. Neither pact
// lets you attack, so instead of a doomed attack the button offers to break
// the pact, after a sheet that says what that costs
// (client-break-pact-sheet.ts):
// - truce: breaks at once, then the player can attack.
// - alliance: starts the 24h break notice. Nothing is queued (no attack, no
//   muster flag); the player is told they can attack once the 24h are up.
// A Court armistice cannot be broken, so its attack rows stay disabled.
import { tileActionAvailability } from "../client-tile-action-logic/client-tile-action-availability.js";
import { breakAllianceConsequences, breakTruceConsequences, showBreakPactSheet, type BreakPactSheetOptions } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { ClientState } from "../client-state/client-state.js";
import { supplyTradeAttackWarningText } from "../client-supply-trade-attack-warning/client-supply-trade-attack-warning.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import type { ActiveTruceView, FeedSeverity, FeedType, Tile, TileActionDef } from "../client-types.js";

const ATTACK_ROW_IDS: ReadonlyArray<TileActionDef["id"]> = ["launch_attack", "attack_connected_region"];
export const COURT_ARMISTICE_ATTACK_REASON = "Court armistice: no attacks until it ends";
/** Shown on a truced House's attack button, where a cost would be: phones never see the detail tooltip. */
export const BREAKS_TRUCE_NOTE = "Breaks truce";
export const ALLY_NOT_BORDERING_REASON = "That House doesn't border your territory or a linked dock";
// Same "1h 23m" countdown as the Diplomacy and Alliances screens.
const hoursLeft = socialRemainingLabel;

const pendingAllianceBreak = (state: Pick<ClientState, "activeAllianceBreaks">, ownerId: string, nowMs: number) =>
  state.activeAllianceBreaks.find((notice) => notice.otherPlayerId === ownerId && notice.endsAt > nowMs);

/**
 * Rewrites a truced empire's attack rows (in place): enabled, saying the truce
 * must be broken first, or disabled under a Court armistice. Leaves rows
 * alone when there is no truce, or when they are already disabled (spawn
 * protection, no bordering origin): breaking the truce would not make those
 * attackable, so offering a break there would cost the player for nothing.
 * With `supply` given, the supply-trade warning (client-supply-trade-attack-
 * warning.ts) is appended to every enabled attack row's detail, truce or not:
 * attacking ends supply trades. Plain text; renderers escape it.
 */
export const gateAttackRowsOnTruce = (
  rows: TileActionDef[],
  truce: ActiveTruceView | undefined,
  supply?: { state: Parameters<typeof supplyTradeAttackWarningText>[0]; ownerId: string | null | undefined }
): void => {
  const supplyWarning = supply ? supplyTradeAttackWarningText(supply.state, supply.ownerId) : undefined;
  for (const [index, row] of rows.entries()) {
    if (!ATTACK_ROW_IDS.includes(row.id) || row.disabled) continue;
    if (truce) {
      const { loading: _loading, cost: _cost, ...rest } = row;
      rows[index] =
        truce.origin === "court"
          ? { ...rest, detail: "Court armistice", ...tileActionAvailability(false, COURT_ARMISTICE_ATTACK_REASON) }
          // Playtest 2026-11-27: a big gold "Launch Attack" with nothing on it said a truce stood in the way.
          : { ...rest, cost: BREAKS_TRUCE_NOTE, breaksTruce: true, detail: `Truce with ${truce.otherPlayerName}: attacking means breaking it first`, ...tileActionAvailability(true, "") };
    }
    const gated = rows[index]!;
    if (supplyWarning && !gated.disabled) rows[index] = { ...gated, detail: gated.detail ? `${gated.detail} · ${supplyWarning}` : supplyWarning };
  }
};

export const breakTruceAction = (truce: ActiveTruceView): TileActionDef => ({
  id: "break_truce",
  label: "Break Truce",
  ...tileActionAvailability(truce.origin !== "court", "Court armistices cannot be broken", "Locks you out of new truces for 24h")
});

/**
 * Launch Attack on an ally's tile: offers to break the alliance, or says when
 * a pending break ends. Disabled when the tile doesn't border the player's
 * territory or a linked dock, since breaking would not make it attackable.
 * (Deliberately not "No bordering origin tile…", which would make
 * injectMarchAttackActions offer March Attack rows on an ally.)
 */
export const allyLaunchAttackAction = (
  state: Pick<ClientState, "activeAllianceBreaks">,
  ownerId: string,
  reachable: boolean,
  nowMs = Date.now()
): TileActionDef => {
  const pending = pendingAllianceBreak(state, ownerId, nowMs);
  if (!reachable) return { id: "launch_attack", label: "Launch Attack", ...tileActionAvailability(false, ALLY_NOT_BORDERING_REASON) };
  return pending
    ? { id: "launch_attack", label: "Launch Attack", detail: "Oath is breaking", ...tileActionAvailability(false, `Oath ends in ${hoursLeft(pending.endsAt, nowMs)}; attack after that`) }
    : { id: "launch_attack", label: "Launch Attack", detail: "Bound by fealty: attacking means breaking the oath (24h notice)", ...tileActionAvailability(true, "") };
};

export type PactAttackGateDeps = {
  isTileOwnedByAlly: (tile: Tile) => boolean;
  activeTruceWithPlayer: (playerId?: string | null) => ActiveTruceView | undefined;
  playerNameForOwner: (ownerId: string) => string;
  breakTruce: (playerId: string) => void;
  breakAlliance: (playerId: string) => void;
  pushFeed: (message: string, type: FeedType, severity?: FeedSeverity) => void;
  hideTileActionMenu: () => void;
  showSheet?: (options: BreakPactSheetOptions) => boolean;
};

/**
 * Handles Launch Attack / Attack Connected Region on an ally's or truced
 * empire's tile, and Break Truce, by showing the break-pact sheet. Returns
 * false (nothing done) for any other action or target, so the caller
 * launches the attack as usual.
 */
export const dispatchPactGatedAction = (
  actionId: string,
  selected: Tile | undefined,
  state: Pick<ClientState, "me" | "activeAllianceBreaks">,
  deps: PactAttackGateDeps,
  nowMs = Date.now()
): boolean => {
  const ownerId = selected?.ownerId;
  if (!selected || !ownerId || ownerId === state.me || ownerId.startsWith("barbarian")) return false;
  const isAttack = ATTACK_ROW_IDS.includes(actionId as TileActionDef["id"]);
  if (!isAttack && actionId !== "break_truce") return false;
  const showSheet = deps.showSheet ?? showBreakPactSheet;
  if (isAttack && deps.isTileOwnedByAlly(selected)) {
    deps.hideTileActionMenu();
    const name = deps.playerNameForOwner(ownerId);
    const pending = pendingAllianceBreak(state, ownerId, nowMs);
    if (pending) {
      deps.pushFeed(`Your oath of fealty with ${name} is already breaking. You can attack them in ${hoursLeft(pending.endsAt, nowMs)}.`, "alliance", "warn");
      return true;
    }
    showSheet({
      title: `Break your oath with ${name}?`,
      subtitle: `${name} is bound to you by fealty, and liege and sworn House can't attack each other.`,
      consequences: breakAllianceConsequences(name),
      confirmLabel: "Break Oath",
      // The gateway's announcement says when the break completes (social-state-alliance-breaks.ts).
      onConfirm: () => deps.breakAlliance(ownerId)
    });
    return true;
  }
  const truce = deps.activeTruceWithPlayer(ownerId);
  if (!truce) {
    // Never break without the confirmation; the menu may be stale (truce just ended).
    if (!isAttack) deps.pushFeed(`No active truce with ${deps.playerNameForOwner(ownerId)}.`, "alliance", "warn");
    return !isAttack;
  }
  deps.hideTileActionMenu();
  if (truce.origin === "court") {
    deps.pushFeed(`${COURT_ARMISTICE_ATTACK_REASON} with ${truce.otherPlayerName}.`, "alliance", "warn");
    return true;
  }
  showSheet({
    title: `Break truce with ${truce.otherPlayerName}?`,
    subtitle: isAttack
      ? `You have a truce with ${truce.otherPlayerName}. To attack them you must break it first.`
      : `Breaking the truce with ${truce.otherPlayerName} has consequences.`,
    consequences: breakTruceConsequences(truce.otherPlayerName),
    confirmLabel: "Break Truce",
    onConfirm: () => deps.breakTruce(ownerId)
  });
  return true;
};
