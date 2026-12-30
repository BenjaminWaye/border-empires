// Reads ClientState into the "I'm done" lamp's input (client-visit-done.ts), with the checks the agenda, the
// tracker and the town screen already use, so it never suggests what those screens would refuse.

import { foodFixLabel, foodFixPlace } from "../client-food-fix/client-food-fix-store.js";
import type { ClientState } from "../client-state/client-state.js";
import { canPlanScoutFlight, scoutPlanCapacity } from "../client-scout-drone/client-scout-drone-plan.js";
import { garrisonableTownPlotsFor } from "../client-town-plot-garrison/client-town-plot-garrison.js";
import type { Tile } from "../client-types.js";
import { slotTargetForTowns } from "../client-visit-agenda/client-visit-agenda-slot-target.js";
import { agendaInputForState } from "../client-visit-agenda/client-visit-agenda-state.js";
import { visitAgenda } from "../client-visit-agenda/client-visit-agenda.js";
import { beaconManpowerForState, openLandForState } from "./client-visit-done-spend.js";
import { doneSuggestions, type DoneInput, type DoneSuggestion } from "./client-visit-done.js";

type DoneState = ClientState;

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

/** What the FOOD fix's own button says it does, and where that is. */
const foodFix = (): DoneInput["foodFix"] => {
  const label = foodFixLabel();
  const at = foodFixPlace();
  return label && at ? { label, ...at } : undefined;
};

/**
 * Everything to do now. `canBuildOnPlot` builds a town's gated menu (tens of ms in a large world): without it no building
 * or Relay Beacon is suggested.
 */
export const doneSuggestionsForState = (
  state: DoneState, towns: readonly Tile[], flags: DoneInput["flags"], nowMs: number, canBuildOnPlot?: (town: Tile) => boolean
): DoneSuggestion[] => {
  const agendaInput = agendaInputForState(state, towns, nowMs, () => false);
  const land = openLandForState(state);
  const base: DoneInput = {
    attacks: incomingAttacks(state, nowMs),
    flags,
    agenda: visitAgenda(agendaInput),
    foodFix: foodFix(),
    manpower: state.manpower,
    garrisonCost: state.settleManpowerCost,
    site: land.site,
    openLand: land.expand,
    // Until the server has said, every charge counts as ready: no number to offer yet.
    drones: state.scoutDroneCharges && canPlanScoutFlight(state) ? scoutPlanCapacity(state, nowMs) : 0,
    plots: towns.map((town) => ({ town: townName(town), x: town.x, y: town.y, count: garrisonableTownPlotsFor(state, town).length })).filter((row) => row.count > 0)
  };
  const { busy, limit, queued, canStart } = agendaInput.slots;
  if (!canBuildOnPlot || !canStart || busy >= limit || queued > 0) return doneSuggestions(base);
  const target = slotTargetForTowns(state, towns, canBuildOnPlot);
  return doneSuggestions({ ...base, build: target?.kind === "build" ? target : undefined, beaconManpower: beaconManpowerForState(state) });
};
