// The "regiments-test" seed profile (local play only, docs/standing-regiments-plan.md §0):
// the season-20ai world with player-1 set up to try regiments at once. In
// season-20ai player-1 starts on one Settlement with no AFC, so neither
// Regiments card can train anything without hours of growth and income. Here
// player-1 instead holds:
//   - its capital grown to a City (2 regiments) and the land around it;
//   - an active AFC (6 regiments) on open ground a few tiles away, its 3x3
//     footprint claimed;
//   - a muster flag at the far side of that land, to send regiments to;
//   - a rival House next door, player-2, to sign in as and fight (regiments-test-rival.ts);
//   - plenty of manpower (gold is left as season-20ai sets it: upkeep takes a
//     seeded windfall straight back, and regiments cost none).
// Never used by a deployed server: managed runtimes name their seed profile
// explicitly (staging and production use a ruleset, not a seed profile).
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { applyRegimentsTestNearAi, applyRegimentsTestRival, regimentsTestNearAi } from "./regiments-test-rival.js";

const PLAYER_ID = "player-1";
/** AI Houses in the regiments test world: a few to fight, not the season's 20 (they lagged the local server). */
export const REGIMENTS_TEST_AI_PLAYERS = 4;
/** Manpower to start with: enough to train many regiments at once. */

export const REGIMENTS_TEST_MANPOWER = 3_000;
/** Land claimed around the capital (Chebyshev radius). */
const CLAIM_RADIUS = 4;

const key = (x: number, y: number): string => `${x},${y}`;

const isOpenLand = (tile: DomainTileState | undefined): tile is DomainTileState =>
  tile !== undefined && tile.terrain === "LAND" && !tile.town && !tile.resource && !tile.dockId && !tile.afc && !tile.naturalWonder && (!tile.ownerId || tile.ownerId === PLAYER_ID);

const claim = (tiles: Map<string, DomainTileState>, tile: DomainTileState, extra: Partial<DomainTileState> = {}): void => {
  tiles.set(key(tile.x, tile.y), { ...tile, ownerId: PLAYER_ID, ownershipState: "SETTLED", ...extra });
};

/** A 3x3 block of open land centred within CLAIM_RADIUS - 1 of the capital, nearest first; undefined if none. */
const findAfcSite = (tiles: ReadonlyMap<string, DomainTileState>, cx: number, cy: number): { x: number; y: number } | undefined => {
  const candidates: Array<{ x: number; y: number; d: number }> = [];
  for (let dy = -(CLAIM_RADIUS - 1); dy <= CLAIM_RADIUS - 1; dy += 1) {
    for (let dx = -(CLAIM_RADIUS - 1); dx <= CLAIM_RADIUS - 1; dx += 1) {
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (d < 2) continue; // keep the footprint off the capital itself
      candidates.push({ x: cx + dx, y: cy + dy, d });
    }
  }
  candidates.sort((a, b) => a.d - b.d);
  return candidates.find(({ x, y }) => {
    for (let fy = -1; fy <= 1; fy += 1) for (let fx = -1; fx <= 1; fx += 1) if (!isOpenLand(tiles.get(key(x + fx, y + fy)))) return false;
    return true;
  });
};

export type RegimentsTestKitResult = { capital: { x: number; y: number }; afc?: { x: number; y: number }; flag?: { x: number; y: number }; rival?: { x: number; y: number } };

/** Mutates `players` and `tiles` (a private copy of the season-20ai world). Undefined when player-1 has no capital. */
/** `rival` is player-2's starting record; without one there is no rival. */
export const applyRegimentsTestKit = (players: Map<string, DomainPlayer>, tiles: Map<string, DomainTileState>, now = Date.now(), rival?: DomainPlayer): RegimentsTestKitResult | undefined => {
  const player = players.get(PLAYER_ID);
  const capital = [...tiles.values()].find((tile) => tile.ownerId === PLAYER_ID && tile.town);
  if (!player || !capital?.town) return undefined;
  player.manpower = REGIMENTS_TEST_MANPOWER;
  claim(tiles, capital, { town: { ...capital.town, populationTier: "CITY" } });

  const site = findAfcSite(tiles, capital.x, capital.y);
  if (site) {
    for (let fy = -1; fy <= 1; fy += 1) for (let fx = -1; fx <= 1; fx += 1) claim(tiles, tiles.get(key(site.x + fx, site.y + fy))!);
    claim(tiles, tiles.get(key(site.x, site.y))!, { afc: { ownerId: PLAYER_ID, status: "active", activatedAt: now } });
  }

  let flag: { x: number; y: number; d: number } | undefined;
  for (let dy = -CLAIM_RADIUS; dy <= CLAIM_RADIUS; dy += 1) {
    for (let dx = -CLAIM_RADIUS; dx <= CLAIM_RADIUS; dx += 1) {
      const tile = tiles.get(key(capital.x + dx, capital.y + dy));
      if (!tile || tile.terrain !== "LAND" || (tile.ownerId && tile.ownerId !== PLAYER_ID)) continue;
      if (tile.town || tile.afc || tile.dockId) continue;
      claim(tiles, tile);
      // The flag goes on the claimed tile farthest from the AFC, so a march takes a few minutes.
      const from = site ?? capital;
      const d = Math.max(Math.abs(tile.x - from.x), Math.abs(tile.y - from.y));
      const inFootprint = site !== undefined && Math.abs(tile.x - site.x) <= 1 && Math.abs(tile.y - site.y) <= 1;
      if (!inFootprint && (!flag || d > flag.d)) flag = { x: tile.x, y: tile.y, d };
    }
  }
  if (flag) {
    const tile = tiles.get(key(flag.x, flag.y))!;
    tiles.set(key(flag.x, flag.y), { ...tile, muster: { ownerId: PLAYER_ID, amount: 0, mode: "HOLD", setAt: now, updatedAt: now } });
  }
  const rivalTown = rival ? applyRegimentsTestRival(players, tiles, capital, CLAIM_RADIUS, rival, REGIMENTS_TEST_MANPOWER) : undefined;
  if (regimentsTestNearAi()) applyRegimentsTestNearAi(players, tiles, capital, CLAIM_RADIUS, REGIMENTS_TEST_MANPOWER);
  return { capital: { x: capital.x, y: capital.y }, ...(site ? { afc: site } : {}), ...(flag ? { flag: { x: flag.x, y: flag.y } } : {}), ...(rivalTown ? { rival: rivalTown } : {}) };
};
