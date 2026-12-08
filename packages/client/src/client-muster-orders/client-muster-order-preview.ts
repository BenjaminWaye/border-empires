// What a flag's orders go after, as tiles the map rings (owner feedback 2026-12-08: "I can't see a
// preview of my orders"). A client-side reading of the server's targeting
// (apps/simulation/src/runtime-muster-tick/muster-order-targets.ts) on the tiles the player can see:
//
//   hold     enemy frontier and Insurgent tiles touching your land within HOLD_BORDER_RANGE_STEPS
//   advance  hostile tiles touching your land within the advance reach, nearest first
//   towns    hostile towns in sight in reach; none in sight: the border tiles it digs into first, of
//            the House with the most land in sight
//   losses   the House's muster flags and active relay beacons in sight; none: its border tiles it digs into
//
// The rings come from the Orders sheet while it is open and for a few seconds after Set orders, and from
// a selected flag of yours that has orders (orderPreviewRingTiles). Both map renderers draw them through
// the map guide rings (client-map-guide-ring-tiles.ts), so 2D and true 3D show the same tiles.
import { HOLD_BORDER_RANGE_STEPS, MUSTER_ADVANCE_RANGE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { MusterOrderId } from "./client-muster-orders-sheet.js";

/** At most this many rings: the 3D ring overlay draws 32 markers in all, shared with the map guide. */
export const ORDER_PREVIEW_MAX_TILES = 12;
/** How long the rings stay after Set orders. */
export const ORDER_PREVIEW_AFTER_SET_MS = 8_000;

export type OrderPreviewTile = { x: number; y: number };
export type OrderPreview = { tiles: OrderPreviewTile[]; until?: number | undefined };
export type OrderPreviewState = Pick<ClientState, "me" | "tiles" | "allies" | "activeTruces">;

const isInsurgent = (ownerId: string): boolean => ownerId.startsWith("barbarian");

const tileAt = (state: OrderPreviewState, x: number, y: number): Tile | undefined => state.tiles.get(`${wrapX(x, WORLD_WIDTH)},${wrapY(y, WORLD_HEIGHT)}`);

const neighbours = (state: OrderPreviewState, tile: Tile): Array<Tile | undefined> => {
  const out: Array<Tile | undefined> = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (dx !== 0 || dy !== 0) out.push(tileAt(state, tile.x + dx, tile.y + dy));
  return out;
};

const chebyshev = (a: OrderPreviewTile, b: OrderPreviewTile): number => {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

/** How deep in its owner's land a tile sits (0: ringed by that owner's land), as the server's digInRank. */
const digInRank = (state: OrderPreviewState, tile: Tile): number =>
  8 - neighbours(state, tile).filter((n) => n?.terrain === "LAND" && n.ownerId === tile.ownerId).length;

/** The tiles `order` goes after from the flag at (x, y), most wanted first. */
export const orderPreviewTiles = (state: OrderPreviewState, x: number, y: number, order: MusterOrderId | undefined, houseId: string | undefined, nowMs = Date.now()): OrderPreviewTile[] => {
  if (!order || order === "stay") return [];
  const truced = new Set(state.activeTruces.filter((t) => t.endsAt > nowMs).map((t) => t.otherPlayerId));
  const hostile = (ownerId: string | undefined): ownerId is string =>
    Boolean(ownerId) && ownerId !== state.me && !state.allies.includes(ownerId!) && !truced.has(ownerId!);
  const range = order === "hold" ? HOLD_BORDER_RANGE_STEPS : MUSTER_ADVANCE_RANGE_STEPS;
  const flag = { x, y };
  const seen: Tile[] = [];
  for (let dy = -range; dy <= range; dy += 1) {
    for (let dx = -range; dx <= range; dx += 1) {
      const tile = tileAt(state, x + dx, y + dy);
      if (tile && !tile.fogged && tile.terrain === "LAND" && hostile(tile.ownerId)) seen.push(tile);
    }
  }
  const onBorder = (tile: Tile): boolean => neighbours(state, tile).some((n) => n?.ownerId === state.me);
  const nearestFirst = (tiles: Tile[]): Tile[] => [...tiles].sort((a, b) => chebyshev(a, flag) - chebyshev(b, flag));
  const deepestFirst = (tiles: Tile[]): Tile[] => [...tiles].sort((a, b) => digInRank(state, a) - digInRank(state, b) || chebyshev(a, flag) - chebyshev(b, flag));
  const pick = (tiles: Tile[]): OrderPreviewTile[] => tiles.slice(0, ORDER_PREVIEW_MAX_TILES).map((t) => ({ x: t.x, y: t.y }));
  const border = seen.filter(onBorder);
  if (order === "hold") return pick(nearestFirst(border.filter((t) => t.ownershipState === "FRONTIER" || t.ownershipState === "BARBARIAN")));
  if (order === "advance") return pick(nearestFirst(border));
  if (order === "towns") {
    const towns = seen.filter((t) => t.town && !isInsurgent(t.ownerId!));
    if (towns.length > 0) return pick(nearestFirst(towns));
    const counts = new Map<string, number>();
    for (const t of seen) if (!isInsurgent(t.ownerId!)) counts.set(t.ownerId!, (counts.get(t.ownerId!) ?? 0) + 1);
    const quarry = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    return quarry ? pick(deepestFirst(border.filter((t) => t.ownerId === quarry))) : [];
  }
  if (!houseId) return [];
  const house = seen.filter((t) => t.ownerId === houseId);
  const keys = house.filter((t) => t.muster?.ownerId === houseId || (t.economicStructure?.type === "RELAY_BEACON" && t.economicStructure.status === "active"));
  return pick(keys.length > 0 ? nearestFirst(keys) : deepestFirst(house.filter(onBorder)));
};

/** The sheet's preview: set while it is open, then kept ORDER_PREVIEW_AFTER_SET_MS after Set orders, cleared on Cancel. */
export const setOrderPreview = (state: { orderPreview: OrderPreview | undefined }, tiles: OrderPreviewTile[], until?: number): void => {
  state.orderPreview = tiles.length > 0 ? { tiles, until } : undefined;
};

type SelectedFlagState = OrderPreviewState & Pick<ClientState, "selected" | "tilesRevision">;

let selectedCache: { key: string; tiles: OrderPreviewTile[] } | undefined;

/** The order a flag is running, as the sheet names it; undefined for a flag that only stages or marches. */
const runningOrder = (tile: Tile): MusterOrderId | undefined => {
  const muster = tile.muster;
  if (!muster) return undefined;
  if (muster.mode === "HOLD") return muster.focus === "BORDER" ? "hold" : undefined;
  if (muster.mode !== "ADVANCE") return undefined;
  return muster.focus === "TOWNS" ? "towns" : muster.focus === "LOSSES" ? "losses" : "advance";
};

/** Rings for a selected flag of yours that has orders, recomputed only when the selection, its orders or the tiles change. */
const selectedFlagRings = (state: SelectedFlagState, nowMs: number): OrderPreviewTile[] => {
  const selected = state.selected;
  const tile = selected ? state.tiles.get(`${selected.x},${selected.y}`) : undefined;
  const order = tile && tile.muster?.ownerId === state.me ? runningOrder(tile) : undefined;
  if (!tile || !order) return [];
  const key = `${tile.x},${tile.y}|${order}|${tile.muster?.focusOwnerId ?? ""}|${state.tilesRevision}`;
  if (selectedCache?.key !== key) selectedCache = { key, tiles: orderPreviewTiles(state, tile.x, tile.y, order, tile.muster?.focusOwnerId, nowMs) };
  return selectedCache.tiles;
};

/** The order rings to draw now: the sheet's preview while it lasts, else the selected flag's. */
export const orderPreviewRingTiles = (state: Partial<SelectedFlagState> & { orderPreview?: OrderPreview | undefined }, wallNowMs: number): readonly OrderPreviewTile[] => {
  const preview = state.orderPreview;
  if (preview && (preview.until === undefined || wallNowMs < preview.until)) return preview.tiles;
  if (!state.tiles || !state.me || !state.allies || !state.activeTruces || state.tilesRevision === undefined) return [];
  return selectedFlagRings(state as SelectedFlagState, wallNowMs);
};
