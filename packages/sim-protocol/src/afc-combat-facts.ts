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
  /** Standing regiments are on, so forts and siege engines follow shared regiment-walls.ts. */
  regimentsOn?: true;
  factoryEquivalents: { titanium: number; umbrite: number };
}

const regimentDefendersFrom = (value: object): { targetRegimentDefenders: number[] } | Record<string, never> =>
  "targetRegimentDefenders" in value && Array.isArray(value.targetRegimentDefenders) && value.targetRegimentDefenders.every((n: unknown) => typeof n === "number" && Number.isFinite(n))
    ? { targetRegimentDefenders: value.targetRegimentDefenders as number[] }
    : {};
export function parseAfcCombatFacts(json: string | undefined): AfcCombatFacts | undefined {
  if (!json) return undefined;
  try {
    const value: unknown = JSON.parse(json);
    if (!value || typeof value !== "object" || !("factoryEquivalents" in value)) return undefined;
    const factories = value.factoryEquivalents;
    if (!factories || typeof factories !== "object" || !("titanium" in factories) || !("umbrite" in factories) || typeof factories.titanium !== "number" || typeof factories.umbrite !== "number") return undefined;
    return { ...("targetFortWardReady" in value && typeof value.targetFortWardReady === "boolean" ? { targetFortWardReady: value.targetFortWardReady } : {}), ...("targetTownBesieged" in value && typeof value.targetTownBesieged === "boolean" ? { targetTownBesieged: value.targetTownBesieged } : {}), ...regimentDefendersFrom(value), ...("regimentsOn" in value && value.regimentsOn === true ? { regimentsOn: true as const } : {}), factoryEquivalents: { titanium: factories.titanium, umbrite: factories.umbrite } };
  } catch { return undefined; }
}
