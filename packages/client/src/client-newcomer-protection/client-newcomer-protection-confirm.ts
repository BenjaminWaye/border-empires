// Attacking a House ends the player's own newcomer protection (runtime-frontier-command.ts), so it's asked first.
import { newcomerProtectedUntil } from "@border-empires/shared";
import { showBreakPactSheet } from "../client-break-pact-sheet/client-break-pact-sheet.js";
import type { SupplyTradeSheet } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import type { ClientState } from "../client-state/client-state.js";

type ProtectionState = Pick<ClientState, "me" | "tiles">;

const isRivalHouse = (state: ProtectionState, ownerId: string | null | undefined): boolean =>
  Boolean(ownerId) && ownerId !== state.me && !ownerId!.startsWith("barbarian");

/** When the player's own protection ends; undefined without any. */
export const ownNewcomerProtectionUntil = (state: ProtectionState, nowMs: number): number | undefined => {
  for (const tile of state.tiles.values()) {
    if (tile.ownerId !== state.me || (!tile.afc && !tile.town)) continue;
    const until = newcomerProtectedUntil(tile, nowMs);
    if (until !== undefined) return until;
  }
  return undefined;
};

/** "Ends your protection (23h left)", or "": on the attack card itself, before it is launched (playtest 2027-01-05, pt-oldphone). */
export const endsProtectionNote = (state: ProtectionState, ownerIds: ReadonlyArray<string | null | undefined>, nowMs: number = Date.now()): string => {
  const until = ownerIds.some((ownerId) => isRivalHouse(state, ownerId)) ? ownNewcomerProtectionUntil(state, nowMs) : undefined;
  return until === undefined ? "" : `Ends your protection (${socialRemainingLabel(until, nowMs)} left).`;
};

/** Runs `proceed` at once unless an attack on one of `ownerIds` would end the player's protection; then it asks first. */
export const confirmProtectionEnd = (
  state: ProtectionState,
  ownerIds: ReadonlyArray<string | null | undefined>,
  confirmLabel: string,
  proceed: () => void,
  show: SupplyTradeSheet = showBreakPactSheet,
  nowMs: number = Date.now()
): void => {
  const until = ownerIds.some((ownerId) => isRivalHouse(state, ownerId)) ? ownNewcomerProtectionUntil(state, nowMs) : undefined;
  if (until === undefined) return proceed();
  const shown = show({
    title: "End your protection?",
    subtitle: `Your first town and AFC can't be taken for another ${socialRemainingLabel(until, nowMs)}.`,
    consequences: ["Attacking a House ends that at once.", "Insurgents don't count."],
    confirmLabel,
    onConfirm: proceed
  });
  if (!shown) proceed();
};
