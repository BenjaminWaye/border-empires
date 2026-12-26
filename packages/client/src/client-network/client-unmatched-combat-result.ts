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

/** The simulation's own command ids (TERRITORY_AUTO_COMMAND_PREFIX, apps/simulation/src/runtime-types.ts). */
const SERVER_AUTO_COMMAND_PREFIX = "territory-auto:";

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

/** The same line for a claim's FRONTIER_RESULT that is not the dispatch slot's: a flag's step, or a late one. */
export const logUnmatchedFrontierResult = (state: Pick<ClientState, "actionCurrent" | "actionTargetKey">, msg: Record<string, unknown>): void => {
  attackSyncLog("frontier-result-ignored-command-mismatch", {
    actionType: msg.actionType,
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

/** An ACTION_ACCEPTED for a command that is no longer the current one. */
export const logUnmatchedActionAccepted = (state: Pick<ClientState, "actionCurrent" | "actionTargetKey">, msg: Record<string, unknown>): void => {
  attackSyncLog("action-accepted-ignored-command-mismatch", {
    actionType: msg.actionType,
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
 * Whether an unmatched result is still shown: an ATTACK the player sent. Not an EXPAND (a waypoint or claim
 * the player already sees land), and not one the server sent for them (`territory-auto:` ids, such as an
 * offline waypoint drain): those were never shown, and a card each would pile up over the fight in hand.
 */
export const unmatchedCombatResultShown = (msg: Record<string, unknown>): boolean =>
  msg.attackType === "ATTACK" && typeof msg.attackerWon === "boolean" &&
  !(typeof msg.commandId === "string" && msg.commandId.startsWith(SERVER_AUTO_COMMAND_PREFIX));
