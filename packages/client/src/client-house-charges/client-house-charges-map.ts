// What "Show on map" highlights for the focused House Charge, shared by both
// map renderers (client-map-guide-overlays-2d.ts and the true-3D
// client-map-3d-map-guide-overlay.ts). Progressive reveal: exact targets are
// only marked on ground the player has explored (a tile in state.tiles);
// until then a rough dotted circle shows where to look
// (client-house-charges-search-guide.ts).
import type { HouseChargeView } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { correctionAfcsInView } from "./client-house-charges-correction-afcs.js";
import { houseChargeInDeck } from "./client-house-charges-status.js";
import { metropolisHighlight } from "./client-house-charges-landmass.js";
import { regionChargeTileKeys } from "./client-house-charges-garrison-many.js";

export type ChargeMapPoint = { x: number; y: number };
/**
 * `plain`: a Three Monumental Cities landmass, shaded only to show where it is (nothing there needs garrisoning).
 * `owned`: the player's own tile that is not garrisoned yet (frontier), as against land someone else holds or nobody does.
 */
export type ChargeTintTile = ChargeMapPoint & { garrisoned: boolean; plain?: true; owned?: true };

/**
 * How both renderers shade a charge-area tile. Own ungarrisoned frontier and land the player doesn't hold need
 * different looks: a playtester couldn't tell "mine but not garrisoned" from "not mine" until tapping.
 * `ownOpen`: a hollow gold diamond. `garrisoned`: a filled green diamond. `unowned`: a faint dot (CHARGE_MARKER_*).
 */
export type ChargeTintStyle = "plain" | "garrisoned" | "ownOpen" | "unowned";
export const chargeTintStyle = (tile: ChargeTintTile): ChargeTintStyle =>
  tile.plain ? "plain" : tile.garrisoned ? "garrisoned" : tile.owned ? "ownOpen" : "unowned";

type ChargeMapState = Pick<ClientState, "houseCharges" | "houseChargeFocusId" | "tiles" | "me"> & Partial<Pick<ClientState, "tilesRevision" | "garrisonMany">>;

/**
 * Upper bound on shaded tiles, shared with the true-3D overlay's instance buffers. A Survey landmass
 * is at most 600 LAND tiles plus mountains; the explored part of a Three Monumental Cities landmass can be larger.
 */
export const MAX_TINT_TILES = 4_000;
/** Town rings for a Three Monumental Cities landmass, nearest its target first (the 3D ring overlay draws at most 32 markers in all). */
const MAX_TOWN_MARKERS = 24;

const wrap = (value: number, size: number): number => ((value % size) + size) % size;

/** The charge "Show on map" highlights, while it is still in the deck (a charge discarded at the choice's close is not). */
export const focusedHouseCharge = (state: Pick<ClientState, "houseCharges" | "houseChargeFocusId">, nowMs: number = Date.now()): HouseChargeView | undefined => {
  const payload = state.houseCharges;
  if (!state.houseChargeFocusId || !payload) return undefined;
  const charge = payload.charges.find((entry) => entry.id === state.houseChargeFocusId);
  return charge && houseChargeInDeck(payload, charge, nowMs) ? charge : undefined;
};

const explored = (state: ChargeMapState, x: number, y: number): boolean => state.tiles.has(`${x},${y}`);

/** Ring markers for the focused charge: its point targets the player has explored. Unscouted ones get a rough circle instead (client-house-charges-search-guide.ts). */
export const houseChargeMarkerTiles = (state: ChargeMapState): ChargeMapPoint[] => {
  const charge = focusedHouseCharge(state);
  if (!charge) return [];
  // A Three Monumental Cities target is only the middle of the landmass's nearest towns, not a spot to mark:
  // ring the explored towns on the landmass instead, since any of them counts.
  if (charge.kind === "METROPOLIS") return metropolisHighlight(charge, state).towns.slice(0, MAX_TOWN_MARKERS);
  // A Correction's target is the centre of its search circle (the server never sends the rival's landing site):
  // ring (the onboarding highlight) the rival-founded AFCs the player has found or captured instead.
  if (charge.kind === "CORRECTION") return correctionAfcsInView(charge, state).map(({ x, y }) => ({ x, y }));
  if (charge.areaTileKeys) return [];
  return charge.targets.filter((target) => explored(state, target.x, target.y)).map(({ x, y }) => ({ x, y }));
};

const COMPASS = ["east", "southeast", "south", "southwest", "west", "northwest", "north", "northeast"] as const;

const wrappedDelta = (from: number, to: number, size: number): number => {
  const delta = wrap(to - from, size);
  return delta > size / 2 ? delta - size : delta;
};

/**
 * For a charge with one target seen and another still unscouted, a rough
 * bearing from the seen one ("Bromurvault: not scouted yet, about 20 tiles
 * northeast of Auriyrcrown"). Distance is rounded to 5 tiles: a surveyor's
 * bearing, not the exact spot.
 */
export const houseChargeUnscoutedHint = (
  charge: HouseChargeView,
  isExplored: (x: number, y: number) => boolean,
  worldWidth: number,
  worldHeight: number
): string | undefined => {
  if (charge.areaTileKeys || charge.targets.length < 2) return undefined;
  const seen = charge.targets.find((target) => isExplored(target.x, target.y));
  const unseen = charge.targets.find((target) => !isExplored(target.x, target.y));
  if (!seen || !unseen) return undefined;
  const dx = wrappedDelta(seen.x, unseen.x, worldWidth);
  const dy = wrappedDelta(seen.y, unseen.y, worldHeight);
  const distance = Math.max(5, Math.round(Math.hypot(dx, dy) / 5) * 5);
  const octant = ((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8;
  return `${unseen.name}: not scouted yet, about ${distance} tiles ${COMPASS[octant]} of ${seen.name}.`;
};

/**
 * Shaded tiles for a focused landmass, desert or tundra charge: explored tiles only, marked garrisoned when the
 * player holds them. A Three Monumental Cities charge shades the explored part of its landmass, plain.
 */
export const houseChargeTintTiles = (state: ChargeMapState): ChargeTintTile[] => {
  const charge = focusedHouseCharge(state);
  if (charge?.kind === "METROPOLIS") {
    // Drawn every frame: reuse the list (and its outline, below) until the highlight itself changes.
    const highlight = metropolisHighlight(charge, state);
    let tint = plainTintByHighlight.get(highlight);
    if (!tint) {
      tint = highlight.area.slice(0, MAX_TINT_TILES).map(({ x, y }) => ({ x, y, garrisoned: false, plain: true as const }));
      plainTintByHighlight.set(highlight, tint);
    }
    return tint;
  }
  if (charge) return charge.areaTileKeys ? tintForArea(state, charge.areaTileKeys) : [];
  // Garrison Many with no charge focused shades every kept region charge, so the player sees which tiles count.
  return state.garrisonMany?.active ? garrisonManyTint(state) : [];
};

const tintForArea = (state: ChargeMapState, areaKeys: Iterable<string>): ChargeTintTile[] => {
  const tiles: ChargeTintTile[] = [];
  for (const key of areaKeys) {
    if (tiles.length >= MAX_TINT_TILES) break;
    const tile = state.tiles.get(key);
    if (!tile || tile.terrain !== "LAND") continue;
    const mine = tile.ownerId === state.me;
    const garrisoned = mine && tile.ownershipState === "SETTLED";
    tiles.push(mine && !garrisoned ? { x: tile.x, y: tile.y, garrisoned, owned: true } : { x: tile.x, y: tile.y, garrisoned });
  }
  return tiles;
};

// Drawn every frame while Garrison Many is open: reuse the list (and so its cached outline) until tiles or charges change.
let garrisonManyTintCache: { charges: ChargeMapState["houseCharges"]; revision: number; me: string; tiles: ChargeTintTile[] } | undefined;
const garrisonManyTint = (state: ChargeMapState): ChargeTintTile[] => {
  const cached = garrisonManyTintCache;
  if (cached && state.tilesRevision !== undefined && cached.charges === state.houseCharges && cached.revision === state.tilesRevision && cached.me === state.me) return cached.tiles;
  const tiles = tintForArea(state, regionChargeTileKeys(state));
  garrisonManyTintCache = state.tilesRevision === undefined ? undefined : { charges: state.houseCharges, revision: state.tilesRevision, me: state.me, tiles };
  return tiles;
};

const plainTintByHighlight = new WeakMap<object, ChargeTintTile[]>();
const edgesByTint = new WeakMap<readonly ChargeTintTile[], ChargeAreaEdge[]>();

export type ChargeAreaEdge = ChargeMapPoint & { side: "N" | "E" | "S" | "W" };

/** Tile sides on the outline of the shaded area: sides whose neighbour is not shaded. */
export const houseChargeAreaEdges = (tiles: readonly ChargeTintTile[], worldWidth: number, worldHeight: number): ChargeAreaEdge[] => {
  const cached = edgesByTint.get(tiles);
  if (cached) return cached;
  const shaded = new Set(tiles.map((tile) => `${tile.x},${tile.y}`));
  const edges: ChargeAreaEdge[] = [];
  const sides = [["N", 0, -1], ["E", 1, 0], ["S", 0, 1], ["W", -1, 0]] as const;
  for (const tile of tiles) {
    for (const [side, dx, dy] of sides) {
      if (!shaded.has(`${wrap(tile.x + dx, worldWidth)},${wrap(tile.y + dy, worldHeight)}`)) edges.push({ x: tile.x, y: tile.y, side });
    }
  }
  edgesByTint.set(tiles, edges);
  return edges;
};
