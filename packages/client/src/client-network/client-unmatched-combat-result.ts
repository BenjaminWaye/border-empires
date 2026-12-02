import { attackSyncLog } from "../client-debug/client-debug.js";
import type { ClientState } from "../client-state/client-state.js";

// A COMBAT_RESULT whose commandId is neither the dispatch slot's command, a
// detached attack nor a flag's march step. It used to be dropped outright,
// tile changes, card, map marker and flag report together: playtest run 6
// (2026-12-02), pt-predator, pt-warlord and pt-achiever took camp tiles and
// learned they had won only from the Chronicle, with "No combat reports yet"
// on the flag that paid. The gateway sends COMBAT_RESULT only to the attacker
// (combat-resolved-payloads.ts), so an unmatched one is still this player's
// fight. It is shown without touching the dispatch slot, which belongs to
// whatever command is in it now.

/** Logs the unmatched result as the old drop did, so attack-sync diagnostics keep the line. */
export const logUnmatchedCombatResult = (state: Pick<ClientState, "actionCurrent" | "actionTargetKey">, msg: Record<string, unknown>): void => {
  attackSyncLog("combat-result-ignored-command-mismatch", {
    attackType: msg.attackType,
    commandId: msg.commandId,
    clientSeq: msg.clientSeq,
    currentCommandId: state.actionCurrent?.commandId,
    currentClientSeq: state.actionCurrent?.clientSeq,
    currentAction: state.actionCurrent,
    actionTargetKey: state.actionTargetKey,
    target: msg.target,
    origin: msg.origin
  });
};

/**
 * Whether an unmatched result is still shown. Only a full ATTACK outcome: an
 * EXPAND result belongs to a waypoint or claim the player already sees land,
 * and a bare commit (no attackerWon) has nothing to describe without the
 * locked prediction its slot held.
 */
export const unmatchedCombatResultShown = (msg: Record<string, unknown>): boolean =>
  msg.attackType === "ATTACK" && typeof msg.attackerWon === "boolean";
