// What a flag can be sent at. "Attack…" only said "tap a tile up to 30 away": Mark spent five of his ten minutes and two
// drone flights looking for an enemy he already had on the map, and Gerald was asked to tap one when there was none
// (six-player playtest 2026-12-29). The march banner lists the nearest few by name, with the time to get there.
import { AETHER_BRIDGE_NEEDS } from "../client-march-sheet-truth/client-march-sheet-truth.js";
import { MUSTER_MARCH_MAX_DISTANCE_TILES, STRUCTURE_DISPLAY_NAMES, isNewcomerProtected, musterMarchDistanceTiles } from "@border-empires/shared";
import { marchArrivalText, type MarchArrivalState } from "../client-march-arrival/client-march-arrival.js";
import { campCoin } from "../client-attack-sheet-notes/client-camp-reward-note.js";
import { isPlanetaryDefenseCampTile } from "../client-planetary-defense-style.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

type Point = { x: number; y: number };
export type MarchTargetsState = MarchArrivalState & Pick<ClientState, "playerNames"> & Partial<Pick<ClientState, "allies" | "activeTruces" | "tilesRevision">>;
export type MarchTarget = Point & { label: string; tiles: number; arrival: string; /** The whole way, for a march that is a stage of it. */ whole?: number };

export const MARCH_TARGETS_SHOWN = 3;
/** Each candidate's route is a search over the map, so only the nearest few are looked at. */
const ROUTES_CHECKED = 8;
const CACHE_MS = 3_000;

/** What stands on the tile; undefined for plain land. */
const prize = (tile: Tile): string | undefined => {
  if (isPlanetaryDefenseCampTile(tile)) return "Insurgent camp";
  if (tile.town) return tile.town.name ?? (tile.town.populationTier === "SETTLEMENT" ? "Settlement" : "Town");
  if (tile.afc) return "AFC";
  if (tile.fort) return "Fort";
  // A rival's tower stood before the army, and the list said only "Land" (round 20, pt-predator).
  if (tile.observatory) return "Aether Tower";
  if (tile.siegeBattery) return "Siege Battery";
  if (tile.economicStructure?.type === "RELAY_BEACON") return STRUCTURE_DISPLAY_NAMES.RELAY_BEACON;
  return tile.dockId ? "Dock" : undefined;
};

/**
 * A town nobody holds: an army takes it by walking in. It stood beside one and wasn't listed (round 20, pt-predator), and
 * with no enemy near it gives an army something to do that starts no war.
 */
const isOpenTown = (tile: Tile): boolean => Boolean(tile.town) && !tile.ownerId && tile.terrain === "LAND" && flagsFillFromRegimentsOnly();

const owned = (state: Pick<MarchTargetsState, "playerNames">, tile: Tile, what: string): string => {
  if (isPlanetaryDefenseCampTile(tile)) return what;
  const house = tile.ownerId ? state.playerNames.get(tile.ownerId) : undefined;
  return house ? `${what} · ${house}` : what;
};

/** "Dock · House Brassmoor" or "Steamerlock · unclaimed" for a place worth a march, as its button reads; undefined for plain land. */
export const marchPlaceName = (state: Pick<MarchTargetsState, "me" | "playerNames">, tile: Tile | undefined): string | undefined => {
  const openTown = tile !== undefined && isOpenTown(tile);
  const what = tile && (openTown || (tile.ownerId && tile.ownerId !== state.me)) ? prize(tile) : undefined;
  return tile && what && (openTown ? `${what} · unclaimed` : owned(state, tile, what));
};

const isEnemy = (state: MarchTargetsState, tile: Tile, nowMs: number): boolean =>
  Boolean(tile.ownerId) && tile.ownerId !== state.me && tile.terrain === "LAND" && !isNewcomerProtected(tile, nowMs) && !state.allies?.includes(tile.ownerId!) &&
  !state.activeTruces?.some((truce) => truce.otherPlayerId === tile.ownerId && truce.endsAt > nowMs);

/**
 * The nearest camps, towns (nobody's too), AFCs, forts, towers and docks in march range that a route reaches, nearest first. The nearest enemy
 * land joins them when nothing of that House is listed nearer: with a rival's town just taken, only a camp 15 tiles
 * behind the army was offered, not the land it stood beside (round 19, pt-predator). Only what the player's map shows.
 */
export const marchTargets = (state: MarchTargetsState, flag: Point, nowMs = Date.now()): MarchTarget[] => {
  const prizes: Array<{ tile: Tile; label: string; tiles: number }> = [];
  let land: { tile: Tile; label: string; tiles: number } | undefined;
  for (const tile of state.tiles.values()) {
    const openTown = isOpenTown(tile);
    if (!openTown && !isEnemy(state, tile, nowMs)) continue;
    const tiles = musterMarchDistanceTiles(flag.x, flag.y, tile.x, tile.y);
    if (tiles > MUSTER_MARCH_MAX_DISTANCE_TILES) continue;
    const what = prize(tile);
    if (what) prizes.push({ tile, label: openTown ? `${what} · unclaimed` : owned(state, tile, what), tiles });
    else if (!land || tiles < land.tiles) land = { tile, label: owned(state, tile, "Land"), tiles };
  }
  prizes.sort((a, b) => a.tiles - b.tiles || a.tile.x - b.tile.x || a.tile.y - b.tile.y);
  const out: MarchTarget[] = [];
  const places = prizes.slice(0, ROUTES_CHECKED);
  const landAt = land && !places.some(({ tile }) => tile.ownerId === land!.tile.ownerId) ? places.findIndex(({ tiles }) => tiles > land!.tiles) : -1;
  // Behind every place, it is offered only when no march reaches any of them.
  const ordered = !land ? places : landAt >= 0 ? [...places.slice(0, landAt), land, ...places.slice(landAt)] : [...places, land];
  for (const { tile, label, tiles } of ordered) {
    if (out.length >= MARCH_TARGETS_SHOWN || (landAt < 0 && tile === land?.tile && out.length > 0)) break;
    // The march card's own time, the wait for manpower included: the list said "~4 min" and the card "~3 h 47 min"
    // (six-player playtest 2027-01-01, pt-predator).
    const arrival = marchArrivalText(state, flag, tile, nowMs);
    if (arrival) out.push({ x: tile.x, y: tile.y, label, tiles, arrival });
  }
  return out;
};

/** The nearest camp, town or other place of an enemy's the player has seen past march range; undefined with none. */
export const nearestFartherTarget = (state: MarchTargetsState, from: Point, nowMs = Date.now()): Omit<MarchTarget, "arrival"> | undefined => {
  let best: { tile: Tile; what: string; tiles: number } | undefined;
  for (const tile of state.tiles.values()) {
    const what = isEnemy(state, tile, nowMs) ? prize(tile) : undefined;
    if (!what) continue;
    const tiles = musterMarchDistanceTiles(from.x, from.y, tile.x, tile.y);
    if (tiles > MUSTER_MARCH_MAX_DISTANCE_TILES && (!best || tiles < best.tiles)) best = { tile, what, tiles };
  }
  return best && { x: best.tile.x, y: best.tile.y, label: owned(state, best.tile, best.what), tiles: best.tiles };
};

/**
 * The nearest enemy in march range when a march reaches none of them: "No enemy in sight" stood over a rival's border
 * across a lake, and six regiments went home (six-player playtest 2027-01-04, pt-warlord).
 */
export const nearestUnreachableTarget = (state: MarchTargetsState, from: Point, nowMs = Date.now()): Omit<MarchTarget, "arrival"> | undefined => {
  let best: { tile: Tile; tiles: number } | undefined;
  for (const tile of state.tiles.values()) {
    if (!isEnemy(state, tile, nowMs)) continue;
    const tiles = musterMarchDistanceTiles(from.x, from.y, tile.x, tile.y);
    if (tiles <= MUSTER_MARCH_MAX_DISTANCE_TILES && (!best || tiles < best.tiles)) best = { tile, tiles };
  }
  return best && { x: best.tile.x, y: best.tile.y, label: owned(state, best.tile, prize(best.tile) ?? "Land"), tiles: best.tiles };
};

/** "+10 coin" for a camp: two of six asked whether the fight was worth it (six-player playtest 2027-01-01, pt-techtree). */
export const targetRewardText = (state: Pick<MarchTargetsState, "tiles"> & Partial<Pick<ClientState, "domainIds">>, target: Point): string => {
  const coin = campCoin(state, state.tiles.get(`${target.x},${target.y}`));
  return coin > 0 ? `+${coin} coin` : "";
};

let cached: { key: string; at: number; targets: MarchTarget[]; unreachable: Omit<MarchTarget, "arrival"> | undefined } | undefined;

const look = (state: MarchTargetsState, flag: Point, nowMs: number): NonNullable<typeof cached> => {
  const key = `${flag.x},${flag.y}|${state.tilesRevision ?? 0}`;
  const sameFlag = cached?.key.startsWith(`${flag.x},${flag.y}|`);
  if (!cached || !sameFlag || (cached.key !== key && Math.abs(nowMs - cached.at) >= CACHE_MS)) {
    const targets = marchTargets(state, flag, nowMs);
    cached = { key, at: nowMs, targets, unreachable: targets.length > 0 ? undefined : nearestUnreachableTarget(state, flag, nowMs) };
  }
  return cached;
};

/** marchTargets for the banner, which is redrawn every frame. */
export const marchTargetsCached = (state: MarchTargetsState, flag: Point, nowMs: number): MarchTarget[] => look(state, flag, nowMs).targets;

/** Docks link their two ends and an Aether Bridge its own: the march search crosses both (client-march-route.ts). */
export const WATER_CROSSING_HINT = `Armies cross water at docks or by Aether Bridge (${AETHER_BRIDGE_NEEDS}).`;

/** "Land · House Sterncastle has no land route. Armies cross water at docks…", "" when a march reaches an enemy or none is near. */
/** The nearest enemy in range that no route reaches, from the same look as the targets. */
export const unreachableTargetCached = (state: MarchTargetsState, flag: Point, nowMs: number): Omit<MarchTarget, "arrival"> | undefined => look(state, flag, nowMs).unreachable;

export const unreachableTargetText = (state: MarchTargetsState, flag: Point, nowMs: number): string => {
  const near = look(state, flag, nowMs).unreachable;
  return near ? `${near.label}, ${near.tiles} tiles away: no land route. ${WATER_CROSSING_HINT}` : "";
};

const esc = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** `oddsText`: the win chance shown first, "" while unknown. */
export const marchTargetsHtml = (targets: readonly MarchTarget[], oddsText: (target: MarchTarget) => string = () => ""): string =>
  targets.map((t) => `<button type="button" class="v2s-btn march-target" data-march-target="${t.x},${t.y}"><span>${esc(t.label)}</span><small>${[oddsText(t), t.whole ? `${t.tiles} of ${t.whole} tiles` : `${t.tiles} tiles`, t.arrival].filter(Boolean).join(" · ")}</small></button>`).join("");

/** Test seam. */
export const resetMarchTargetsForTest = (): void => {
  cached = undefined;
};
