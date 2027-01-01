// A beaten army falls back with its survivors (owner 2027-01-01; docs/standing-regiments-plan.md §5.5). Until then a flag
// captured with its tile took every regiment on it: one 6.5% Insurgent roll cost a player three whole regiments (six-player
// playtest 2027-01-04, pt-explorer). Regiments that fought the battle keep what it left them, which is their loss already;
// the others, overrun without one (an Insurgent strike is a single roll), lose REGIMENT_OVERRUN_LOSS_SHARE of their
// strength. One left with under REGIMENT_REMNANT_MIN is gone. The rest walk home like a disbanded flag's and refill there.
import type { DomainPlayer } from "@border-empires/game-domain";
import { REGIMENT_OVERRUN_LOSS_SHARE, REGIMENT_REMNANT_MIN, type FlagRegiment } from "@border-empires/shared";
import { sendFlagRegimentsHome } from "./flag-regiments-home.js";

const totals = { fellBack: 0, destroyed: 0 };

/** Starts the survivors home; returns how many regiments were lost, how many fell back, and the strength these kept. */
export const armyFallsBack = (
  player: DomainPlayer,
  regiments: readonly FlagRegiment[] | undefined,
  flag: { x: number; y: number },
  now: number,
  fought: ReadonlySet<string> = new Set()
): { destroyed: number; fellBack: number; strength: number } => {
  if (!regiments?.length) return { destroyed: 0, fellBack: 0, strength: 0 };
  const survivors = regiments
    .map(({ resting: _resting, ...regiment }) => (fought.has(regiment.id) ? regiment : { ...regiment, size: Math.round(regiment.size * (1 - REGIMENT_OVERRUN_LOSS_SHARE) * 10) / 10 }))
    .filter((regiment) => regiment.size >= REGIMENT_REMNANT_MIN);
  const strength = sendFlagRegimentsHome(player, survivors, flag.x, flag.y, now);
  const destroyed = regiments.length - survivors.length;
  totals.fellBack += survivors.length;
  totals.destroyed += destroyed;
  return { destroyed, fellBack: survivors.length, strength };
};

/** Lines for /metrics; monotonic across a runtime rebuild. */
export const renderRegimentFallBackPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_beaten_total counter",
  `sim_regiment_beaten_total{outcome="fell_back"} ${totals.fellBack}`,
  `sim_regiment_beaten_total{outcome="destroyed"} ${totals.destroyed}`
];
