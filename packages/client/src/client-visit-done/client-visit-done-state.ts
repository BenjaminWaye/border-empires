// Reads ClientState into the "I'm done" lamp's input (client-visit-done.ts), with the checks the agenda, the
// tracker and the town screen already use, so it never suggests what those screens would refuse.

import { foodFixLabel } from "../client-food-fix/client-food-fix-store.js";
import type { ClientState } from "../client-state/client-state.js";
import { garrisonableTownPlotsFor } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import type { Tile } from "../client-types.js";
import { slotTargetForTowns } from "../client-visit-agenda/client-visit-agenda-slot-target.js";
import { agendaInputForState } from "../client-visit-agenda/client-visit-agenda-state.js";
import { visitAgenda } from "../client-visit-agenda/client-visit-agenda.js";
import { doneSuggestions, DONE_SUGGESTION_CAP, type DoneInput, type DoneSuggestion } from "./client-visit-done.js";

type DoneState = Parameters<typeof agendaInputForState>[0] & Pick<ClientState, "incomingAttacksByTile">;

const townName = (tile: Tile): string => tile.town?.name ?? tile.townName ?? `Town ${tile.x}, ${tile.y}`;

const incomingAttacks = (state: DoneState, nowMs: number): Array<{ x: number; y: number; attackerName: string }> => {
  const rows: Array<{ x: number; y: number; attackerName: string; at: number }> = [];
  for (const [key, attack] of state.incomingAttacksByTile) {
    const tile = state.tiles.get(key);
    if (attack.resolvesAt <= nowMs || !tile || tile.ownerId !== state.me) continue;
    rows.push({ x: tile.x, y: tile.y, attackerName: attack.attackerName || "A rival", at: attack.resolvesAt });
  }
  return rows.sort((a, b) => a.at - b.at);
};

/**
 * Up to three things to do now. `canBuildOnPlot` builds a town's gated menu (tens of ms in a large world), so it is
 * asked only when the cheap checks leave room for a row; without it no build is suggested.
 */
export const doneSuggestionsForState = (
  state: DoneState, towns: readonly Tile[], flags: DoneInput["flags"], nowMs: number, canBuildOnPlot?: (town: Tile) => boolean
): DoneSuggestion[] => {
  const agendaInput = agendaInputForState(state, towns, nowMs, () => false);
  const base: DoneInput = {
    attacks: incomingAttacks(state, nowMs),
    flags,
    agenda: visitAgenda(agendaInput),
    foodFix: foodFixLabel(),
    manpower: state.manpower,
    garrisonCost: state.settleManpowerCost,
    plots: towns.map((town) => ({ town: townName(town), x: town.x, y: town.y, count: garrisonableTownPlotsFor(state, town).length })).filter((row) => row.count > 0)
  };
  const { busy, limit, queued } = agendaInput.slots;
  const cheap = doneSuggestions(base);
  if (!canBuildOnPlot || cheap.length >= DONE_SUGGESTION_CAP || busy >= limit || queued > 0) return cheap;
  const target = slotTargetForTowns(state, towns, canBuildOnPlot);
  return target?.kind === "build" ? doneSuggestions({ ...base, build: target }) : cheap;
};
