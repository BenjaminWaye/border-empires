// A failed attack hands the tile it launched from to the defender (runtime-lock-resolution-lost-origin.ts), unless a
// fort holds it or, with regiments on, regiments still stand on the attacker's flag there once the battle's losses are
// paid (owner 2026-12-27: regiments on a flag defend its tile). The AI lost four regiments with their flag after one
// attack that had cost it 51 manpower. An attack that costs the flag its last regiment still loses the tile.
import type { DomainTileState } from "@border-empires/game-domain";
import { flagRegimentsAfterSpend } from "@border-empires/shared";
import { simulationTileKey } from "../seed-state/seed-state.js";

let launchTilesHeld = 0;

/** `loss` is what this attack takes off the flag that paid for it, of the `committed` it sent. */
export const launchTileHeldByRegiments = (
  origin: DomainTileState | undefined,
  attack: { playerId: string; musterSourceKey?: string | undefined; loss: number; committed: number }
): boolean => {
  const muster = origin?.muster;
  if (!origin || !muster?.regiments?.length || muster.ownerId !== attack.playerId) return false;
  const originKey = simulationTileKey(origin.x, origin.y);
  const paidHere = (attack.musterSourceKey ?? originKey) === originKey;
  const left = paidHere ? flagRegimentsAfterSpend(muster.regiments, muster.amount, attack.loss, attack.committed) : muster.regiments;
  if (left.length === 0) return false;
  launchTilesHeld += 1;
  return true;
};

export const renderLaunchTileHeldPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_launch_tile_held_total counter",
  `sim_regiment_launch_tile_held_total ${launchTilesHeld}`
];
