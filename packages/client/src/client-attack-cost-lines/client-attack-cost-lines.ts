// What an attack costs, said on its confirm before Go (Playtest Run 6, pt-warlord / pt-predator: players
// attacked without knowing the price). Each line mirrors a sim rule:
// - Manpower (runtime-combat-support.ts buildLockedCombatResolution): exactly the commitment, win or lose. A battle
//   between regiments differs and has its own line (client-regiments-attack-sheet.ts).
// - Town growth (runtime-population-growth.ts): while an ATTACK is in flight, the minute growth tick pauses for an
//   hour every town within NEARBY_WAR_RADIUS of its launch or target tile, unless the owner has Citadel Reserves
//   (townGrowthIgnoresNearbyWar). The tick samples once a minute, so a short fight may slip between two ticks:
//   "may", not "will".
import { AFC_SPECIALIZATIONS, type AfcSpecializationEffects } from "@border-empires/shared";
import { NEARBY_WAR_PAUSE_MS, NEARBY_WAR_RADIUS } from "@border-empires/game-domain";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

/** "Spends 120 MP win or lose" for the summed commitments (each the chosen one, else the target's floor); "" for none. */
export const attackSpendLine = (commits: readonly number[]): string => {
  const total = Math.round(commits.reduce((sum, commit) => sum + Math.max(0, commit), 0));
  return total > 0 ? `Spends ${total} MP win or lose` : "";
};

/**
 * "Pool and flag hold 101 MP · may stop short" when the attack can spend more than the player has: the pool plus
 * what the flags already hold. Fast playtest run 4: "Spends 1210 MP" said nothing about the 101 on hand. "" when it fits.
 */
export const attackShortfallLine = (state: Pick<ClientState, "tiles" | "me" | "manpower">, commits: readonly number[]): string => {
  const need = commits.reduce((sum, commit) => sum + Math.max(0, commit), 0);
  let held = 0;
  for (const tile of state.tiles.values()) if (tile.muster?.ownerId === state.me) held += tile.muster.amount;
  const onHand = Math.floor(state.manpower) + Math.floor(held);
  if (need <= onHand) return "";
  return `${held >= 1 ? "Pool and flags hold" : "Pool holds"} ${onHand.toLocaleString("en-US")} MP · may stop short`;
};

type GrowthState = Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "domainIds">>;

/** Citadel Reserves (AFC Bastion I): this House's towns keep growing through nearby fighting. */
export const townsGrowThroughWar = (domainIds: readonly string[] | undefined): boolean =>
  AFC_SPECIALIZATIONS.some((spec) => {
    const effects: AfcSpecializationEffects = spec.effects;
    return domainIds?.includes(spec.id) === true && (effects.townGrowthIgnoresNearbyWar ?? 0) > 0;
  });

/**
 * How many of the player's garrisoned towns sit within NEARBY_WAR_RADIUS of any of `points` (the fight's launch and
 * target tiles). Raw coordinate distance, no wrap, exactly as the sim measures it.
 */
export const ownTownsNearFight = (state: GrowthState, points: ReadonlyArray<{ x: number; y: number }>, keyFor: (x: number, y: number) => string): number => {
  const found = new Set<string>();
  for (const p of points) {
    for (let dy = -NEARBY_WAR_RADIUS; dy <= NEARBY_WAR_RADIUS; dy += 1) {
      for (let dx = -NEARBY_WAR_RADIUS; dx <= NEARBY_WAR_RADIUS; dx += 1) {
        const tile: Tile | undefined = state.tiles.get(keyFor(p.x + dx, p.y + dy));
        if (!tile?.town || tile.ownerId !== state.me || tile.ownershipState !== "SETTLED") continue;
        if (Math.abs(tile.x - p.x) > NEARBY_WAR_RADIUS || Math.abs(tile.y - p.y) > NEARBY_WAR_RADIUS) continue;
        found.add(`${tile.x},${tile.y}`);
      }
    }
  }
  return found.size;
};

const PAUSE_HOURS = Math.round(NEARBY_WAR_PAUSE_MS / 3_600_000);

/** "May pause growth 1h in 2 of your towns"; "" when none is near or the towns grow through war. */
export const nearbyWarGrowthLine = (state: GrowthState, points: ReadonlyArray<{ x: number; y: number }>, keyFor: (x: number, y: number) => string): string => {
  if (townsGrowThroughWar(state.domainIds)) return "";
  const count = ownTownsNearFight(state, points, keyFor);
  if (count === 0) return "";
  return `May pause growth ${PAUSE_HOURS}h in ${count === 1 ? "1 of your towns" : `${count} of your towns`}`;
};

/** A confirm sheet's notes, one per line (the sheet and the battle screen both show them line by line). */
export const sheetNoteLines = (...lines: readonly string[]): string => lines.filter(Boolean).join("\n");
