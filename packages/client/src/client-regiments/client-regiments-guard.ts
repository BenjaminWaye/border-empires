// What stands behind a tile of yours while regiments are on (playtest 2026-12-27: nothing said what defended a tile
// under attack, or that a waiting regiment guards the land around its home). Regiments on a flag guard the land
// around it too, and the flag's own tile even on frontier land (owner 2026-12-27). Same rule as the sim's regimentBattleDefenders (regiments/regiment-battle-attack.ts).
import { REGIMENT_GARRISON_RADIUS_TILES, WORLD_HEIGHT, WORLD_WIDTH, isFlagHeldFrontierTile, regimentHomeAt, wrapX, wrapY, wrappedChebyshevDistance } from "@border-empires/shared";
import type { TileFact } from "../client-hud-v2/client-hud-v2-tile-facts.js";
import type { Tile } from "../client-types.js";
import { regimentBattleAt } from "./client-regiments-attack-sheet.js";
import { clientRegiments } from "./client-regiments-state.js";

type GuardState = { me: string; tiles?: ReadonlyMap<string, Tile> };

const plural = (count: number): string => `${count} regiment${count === 1 ? "" : "s"}`;

const inRange = (ax: number, ay: number, tile: Pick<Tile, "x" | "y">): boolean =>
  wrappedChebyshevDistance(ax, ay, tile.x, tile.y) <= REGIMENT_GARRISON_RADIUS_TILES;

/** Your regiments on flags close enough to join a battle for this tile. */
const flagGuards = (tile: Pick<Tile, "x" | "y">, state: GuardState): number => {
  const r = REGIMENT_GARRISON_RADIUS_TILES;
  let count = 0;
  for (let y = tile.y - r; y <= tile.y + r; y += 1) {
    for (let x = tile.x - r; x <= tile.x + r; x += 1) {
      const muster = state.tiles?.get(`${wrapX(x, WORLD_WIDTH)},${wrapY(y, WORLD_HEIGHT)}`)?.muster;
      if (muster?.ownerId === state.me) count += muster.regiments?.length ?? 0;
    }
  }
  return count;
};

/** Your regiments that would join a battle for this tile: waiting in a home in range, or on a flag in range. */
export const guardingRegiments = (tile: Pick<Tile, "x" | "y">, state: GuardState): number =>
  (clientRegiments()?.regiments ?? []).filter(
    (regiment) =>
      regiment.status === "STATIONED" &&
      regiment.size > 0 &&
      inRange(regiment.homeX, regiment.homeY, tile) &&
      regimentHomeAt(state.tiles?.get(`${regiment.homeX},${regiment.homeY}`), state.me) !== undefined
  ).length + flagGuards(tile, state);

/** Whether a regiment's home fell: sent home, it walks to another town. False when the client doesn't hold the home's tile. */
export const regimentHomeLost = ({ homeX, homeY }: { homeX: number; homeY: number }, state: GuardState): boolean => {
  const home = state.tiles?.get(`${homeX},${homeY}`);
  return home !== undefined && home.ownerId !== state.me;
};

/** How many regiments on your flag have lost their home. */
export const homelessFlagRegiments = (tile: Pick<Tile, "muster">, state: GuardState): number =>
  !clientRegiments() || tile.muster?.ownerId !== state.me
    ? 0
    : (tile.muster.regiments ?? []).filter((regiment) => regimentHomeLost(regiment, state)).length;

/** What an attack on a rival's tile would meet: the regiments its flag shows, or the ones the server counted for the odds. */
const rivalGuardFacts = (tile: Tile, me: string): TileFact[] => {
  const facts: TileFact[] = [];
  const flag = tile.muster?.ownerId === tile.ownerId ? tile.muster?.regiments : undefined;
  if (flag?.length) facts.push({ label: "Flag", value: `${plural(flag.length)}, ${Math.round(flag.reduce((sum, r) => sum + r.size, 0))} strong` });
  const battle = regimentBattleAt(me, tile);
  if (battle?.regiments !== undefined) {
    const garrison = tile.ownershipState === "SETTLED" ? "Garrison" : "";
    const army = battle.regiments > 0 ? `${plural(battle.regiments)}, ${battle.strength ?? 0} strong` : "";
    facts.push({ label: "Defended by", value: [garrison, army].filter(Boolean).join(" + ") || "Nobody" });
  }
  return facts;
};

/** The tile panel's fact on what defends your own land; none for other tiles or while the feature is off. */
export const guardFacts = (tile: Tile, state: GuardState): TileFact[] => {
  if (!clientRegiments() || tile.terrain !== "LAND") return [];
  if (tile.ownerId !== state.me) return rivalGuardFacts(tile, state.me);
  const homeless = homelessFlagRegiments(tile, state);
  const homeLost: TileFact[] = homeless > 0 ? [{ label: "Home lost", value: `${plural(homeless)} will walk to a town with room`, tone: "warn" }] : [];
  if (tile.ownershipState !== "SETTLED" && !isFlagHeldFrontierTile(tile)) return homeLost;
  const guards = guardingRegiments(tile, state);
  // Frontier a flag holds has no garrison, only the flag's regiments.
  if (tile.ownershipState !== "SETTLED") return [...homeLost, { label: "Defended by", value: plural(guards) }];
  return [...homeLost, { label: "Defended by", value: guards > 0 ? `Garrison + ${plural(guards)}` : `Garrison only · no regiment within ${REGIMENT_GARRISON_RADIUS_TILES} tiles` }];
};
