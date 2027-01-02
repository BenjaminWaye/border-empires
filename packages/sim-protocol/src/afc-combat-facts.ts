import type { RegimentFlagFacts } from "@border-empires/shared";

export interface AfcCombatFacts {
  targetFortWardReady?: boolean;
  /** The target is the summarised player's besieged town (shared town-siege.ts), from the sim's full tile map. */
  targetTownBesieged?: boolean;
  /**
   * With regiments on, an attack on the target is a battle (sim regiment-battle-attack.ts): the strengths of the
   * summarised player's regiments that would defend it, nearest first (the militia is not listed; the preview
   * raises it from the tile's floor). Absent when no battle is fought (an Insurgent camp, undefended frontier).
   */
  targetRegimentDefenders?: number[];
  /** What each of those regiments' soldiers counts for, from its rank (shared regiment-tactics.ts); absent when all are recruits. */
  targetRegimentBonuses?: number[];
  /** The summarised player's flags with regiments near the target or to march on it: they flank an attack and carry its ranks. */
  regimentFlags?: RegimentFlagFacts[];
  /** Standing regiments are on, so forts and siege engines follow shared regiment-walls.ts. */
  regimentsOn?: true;
  factoryEquivalents: { titanium: number; umbrite: number };
}

const regimentDefendersFrom = (value: object): { targetRegimentDefenders: number[] } | Record<string, never> =>
  "targetRegimentDefenders" in value && Array.isArray(value.targetRegimentDefenders) && value.targetRegimentDefenders.every((n: unknown) => typeof n === "number" && Number.isFinite(n))
    ? { targetRegimentDefenders: value.targetRegimentDefenders as number[] }
    : {};
const isNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const bonusesFrom = (value: object): Pick<AfcCombatFacts, "targetRegimentBonuses"> =>
  "targetRegimentBonuses" in value && Array.isArray(value.targetRegimentBonuses) && value.targetRegimentBonuses.every(isNumber) ? { targetRegimentBonuses: value.targetRegimentBonuses } : {};
const isFlagFacts = (raw: unknown): raw is RegimentFlagFacts => {
  if (!raw || typeof raw !== "object") return false;
  const flag = raw as Record<string, unknown>;
  return isNumber(flag.x) && isNumber(flag.y) && Array.isArray(flag.regiments) && flag.regiments.every((r: unknown) => Boolean(r) && isNumber((r as { size?: unknown }).size) && isNumber((r as { wins?: unknown }).wins));
};
const regimentFlagsFrom = (value: object): Pick<AfcCombatFacts, "regimentFlags"> =>
  "regimentFlags" in value && Array.isArray(value.regimentFlags) && value.regimentFlags.every(isFlagFacts) ? { regimentFlags: value.regimentFlags } : {};

export function parseAfcCombatFacts(json: string | undefined): AfcCombatFacts | undefined {
  if (!json) return undefined;
  try {
    const value: unknown = JSON.parse(json);
    if (!value || typeof value !== "object" || !("factoryEquivalents" in value)) return undefined;
    const factories = value.factoryEquivalents;
    if (!factories || typeof factories !== "object" || !("titanium" in factories) || !("umbrite" in factories) || typeof factories.titanium !== "number" || typeof factories.umbrite !== "number") return undefined;
    return { ...("targetFortWardReady" in value && typeof value.targetFortWardReady === "boolean" ? { targetFortWardReady: value.targetFortWardReady } : {}), ...("targetTownBesieged" in value && typeof value.targetTownBesieged === "boolean" ? { targetTownBesieged: value.targetTownBesieged } : {}), ...regimentDefendersFrom(value), ...bonusesFrom(value), ...regimentFlagsFrom(value), ...("regimentsOn" in value && value.regimentsOn === true ? { regimentsOn: true as const } : {}), factoryEquivalents: { titanium: factories.titanium, umbrite: factories.umbrite } };
  } catch { return undefined; }
}
