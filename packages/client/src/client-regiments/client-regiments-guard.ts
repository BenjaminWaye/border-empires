// What stands behind a tile of yours while regiments are on (playtest 2026-12-27: nothing said what defended a tile
// under attack, that a waiting regiment guards the land around its home, or that a flag on frontier land falls,
// regiments and all, to one attack). The tile panel shows guardFacts; the map alert for a flag at risk
// reads exposedFlagNote. Same rule as the sim's regimentBattleDefenders (regiments/regiment-battle-attack.ts).
import { REGIMENT_GARRISON_RADIUS_TILES, regimentHomeAt } from "@border-empires/shared";
import type { TileFact } from "../client-hud-v2/client-hud-v2-tile-facts.js";
import type { Tile } from "../client-types.js";
import { clientRegiments } from "./client-regiments-state.js";

type GuardState = { me: string; tiles?: ReadonlyMap<string, Tile> };

const plural = (count: number): string => `${count} regiment${count === 1 ? "" : "s"}`;

/** Your regiments waiting in a home close enough to join a battle for this tile. */
export const guardingRegiments = (tile: Pick<Tile, "x" | "y">, state: GuardState): number =>
  (clientRegiments()?.regiments ?? []).filter(
    (regiment) =>
      regiment.status === "STATIONED" &&
      regiment.size > 0 &&
      Math.max(Math.abs(regiment.homeX - tile.x), Math.abs(regiment.homeY - tile.y)) <= REGIMENT_GARRISON_RADIUS_TILES &&
      regimentHomeAt(state.tiles?.get(`${regiment.homeX},${regiment.homeY}`), state.me) !== undefined
  ).length;

export const EXPOSED_FLAG_TITLE = "Flag at risk";

/**
 * Regiments on your flag whose home fell: sent home, they are lost with it (docs/standing-regiments-plan.md, Loss).
 * Playtest 2026-12-27: one vanished that way with no warning. A home whose tile the client doesn't hold is left out.
 */
export const homelessFlagRegiments = (tile: Pick<Tile, "muster">, state: GuardState): number =>
  !clientRegiments() || tile.muster?.ownerId !== state.me
    ? 0
    : (tile.muster.regiments ?? []).filter(({ homeX, homeY }) => {
        const home = state.tiles?.get(`${homeX},${homeY}`);
        return home !== undefined && home.ownerId !== state.me;
      }).length;

/** The warning for your flag holding regiments on frontier land; "" for any other tile. */
export const exposedFlagNote = (tile: Pick<Tile, "ownerId" | "ownershipState" | "muster">, state: GuardState): string => {
  const { me } = state;
  const held = tile.muster?.ownerId === me ? tile.muster.regiments?.length ?? 0 : 0;
  if (!clientRegiments() || held === 0 || tile.ownerId !== me || tile.ownershipState !== "FRONTIER") return "";
  return `One attack on this frontier tile destroys ${plural(held)}. ${homelessFlagRegiments(tile, state) > 0 ? "Garrison it." : "Garrison it or send them home."}`;
};

/** The tile panel's fact on what defends your own land; none for other tiles or while the feature is off. */
export const guardFacts = (tile: Tile, state: GuardState): TileFact[] => {
  if (!clientRegiments() || tile.terrain !== "LAND" || tile.ownerId !== state.me) return [];
  const homeless = homelessFlagRegiments(tile, state);
  const homeLost: TileFact[] = homeless > 0 ? [{ label: "Home lost", value: `${plural(homeless)} ${homeless === 1 ? "is" : "are"} lost if sent home`, tone: "warn" }] : [];
  if (exposedFlagNote(tile, state)) return [...homeLost, { label: "At risk", value: `One attack destroys ${plural(tile.muster?.regiments?.length ?? 0)}`, tone: "warn" }];
  if (tile.ownershipState !== "SETTLED") return homeLost;
  const guards = guardingRegiments(tile, state);
  return [...homeLost, { label: "Defended by", value: guards > 0 ? `Militia + ${plural(guards)}` : `Militia only · no regiment within ${REGIMENT_GARRISON_RADIUS_TILES} tiles` }];
};
