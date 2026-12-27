// What a flag's orders go after, as tiles the map rings (owner feedback 2026-12-08: "I can't see a
// preview of my orders"). A client-side reading of the server's targeting
// (apps/simulation/src/runtime-muster-tick/muster-order-targets.ts) on the tiles the player can see:
//
//   hold     enemy frontier and Insurgent tiles touching your land within HOLD_BORDER_RANGE_STEPS
//   advance  hostile tiles touching your land within the advance reach, nearest first
//   towns    hostile towns it knows of in reach (in sight, or remembered in the fog), Insurgent ones only
//            where a walk reaches them; none: the border tiles it digs into first, of the House with the
//            most land in sight
//   losses   the House's muster flags and active relay beacons in sight; none: its border tiles it digs into
//
// The marks come from the Orders panel while it is open (it previews as you pick, owner 2026-12-09), for
// a few seconds after the orders are sent, and from a selected flag of yours that has orders
// (orderPreviewMarks). Both map renderers draw them as order marks (client-muster-order-marks.ts).
import { HOLD_BORDER_RANGE_STEPS, MUSTER_ADVANCE_RANGE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import type { MusterOrderId } from "./client-muster-orders-sheet.js";
import { flagsFillFromRegimentsOnly } from "../client-regiments/client-regiments-flag-note.js";
import { reachableTowns } from "./client-muster-order-reach.js";

/** At most this many target marks, nearest or most wanted first. */
export const ORDER_PREVIEW_MAX_TILES = 12;
/** How long the marks stay after Set orders. */
export const ORDER_PREVIEW_AFTER_SET_MS = 8_000;

export type OrderPreviewTile = { x: number; y: number };
/**
 * `from` is the flag the marks belong to: the path runs from it to the first target. `live` (the open panel's
 * pick) re-reads the targets when the tiles change, so chunks that load after the camera jumps, or a front
 * that moves while the panel sits open, show. Empty `tiles` shows nothing (not the flag's current orders).
 */
export type OrderPreview = {
  from: OrderPreviewTile;
  tiles: OrderPreviewTile[];
  until?: number | undefined;
  live?: { order: MusterOrderId; houseId: string | undefined; revision: number } | undefined;
};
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

/** What an order goes after, and one line saying so for the Orders panel. */
export type OrderPreviewResult = { tiles: OrderPreviewTile[]; line: string };

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** The tiles `order` goes after from the flag at (x, y), most wanted first, and what they are. */
export const orderPreview = (
  state: OrderPreviewState,
  x: number,
  y: number,
  order: MusterOrderId | undefined,
  houseId: string | undefined,
  houseNameOf: (ownerId: string) => string = () => "that House",
  nowMs = Date.now()
): OrderPreviewResult => {
  // Stay marks nothing; the sheet's order line already says what it does, so no second summary.
  if (!order || order === "stay") return { tiles: [], line: "" };
  const truced = new Set(state.activeTruces.filter((t) => t.endsAt > nowMs).map((t) => t.otherPlayerId));
  const hostile = (ownerId: string | undefined): ownerId is string =>
    Boolean(ownerId) && ownerId !== state.me && !state.allies.includes(ownerId!) && !truced.has(ownerId!);
  const range = order === "hold" ? HOLD_BORDER_RANGE_STEPS : MUSTER_ADVANCE_RANGE_STEPS;
  const flag = { x, y };
  const seen: Tile[] = [];
  // Hostile towns remembered in the fog: Take towns goes after those too (territory sees one tile past
  // your land, so a town a few tiles off is fogged), as the server's muster-known-towns.ts.
  const fogTowns: Tile[] = [];
  for (let dy = -range; dy <= range; dy += 1) {
    for (let dx = -range; dx <= range; dx += 1) {
      const tile = tileAt(state, x + dx, y + dy);
      if (!tile || tile.terrain !== "LAND" || !hostile(tile.ownerId)) continue;
      if (!tile.fogged) seen.push(tile);
      else if (tile.town) fogTowns.push(tile);
    }
  }
  const onBorder = (tile: Tile): boolean => neighbours(state, tile).some((n) => n?.ownerId === state.me);
  const nearestFirst = (tiles: Tile[]): Tile[] => [...tiles].sort((a, b) => chebyshev(a, flag) - chebyshev(b, flag));
  // As the server's digScore: depth weighs 3 steps per missing own-land neighbour, plus distance from the flag.
  const digScore = (t: Tile): number => digInRank(state, t) * 3 + chebyshev(t, flag);
  const deepestFirst = (tiles: Tile[]): Tile[] => [...tiles].sort((a, b) => digScore(a) - digScore(b));
  const pick = (tiles: Tile[]): OrderPreviewTile[] => tiles.slice(0, ORDER_PREVIEW_MAX_TILES).map((t) => ({ x: t.x, y: t.y }));
  // With regiments on the map's marks speak for themselves (owner 2026-12-27: "this is a game not a book"), so
  // `short` is only what they can't show.
  const result = (tiles: Tile[], line: string, short = tiles.length > 0 ? "" : "Nothing in reach yet."): OrderPreviewResult =>
    ({ tiles: pick(tiles), line: flagsFillFromRegimentsOnly() ? short : line });
  const border = seen.filter(onBorder);
  if (order === "hold") {
    const frontier = nearestFirst(border.filter((t) => t.ownershipState === "FRONTIER" || t.ownershipState === "BARBARIAN"));
    return result(frontier, frontier.length > 0
      ? `Marked: ${plural(frontier.length, "enemy frontier tile", "enemy frontier tiles")} it will retake. It never attacks settled land.`
      : `No enemy frontier next to your land now. The flag retakes any that creeps within ${HOLD_BORDER_RANGE_STEPS} steps.`);
  }
  if (order === "advance") {
    const near = nearestFirst(border);
    return result(near, near.length > 0
      ? `Marked: the nearest ${plural(Math.min(near.length, ORDER_PREVIEW_MAX_TILES), "hostile tile", "hostile tiles")} it attacks first.`
      : "Nothing hostile touches your land in reach now. The flag crosses open land toward the nearest hostile it can see.");
  }
  if (order === "towns") {
    // As the server (muster-order-targets.ts): towns of Houses whose land touches yours, or Insurgent towns;
    // else dig into the House it already dug into (`houseId`, the flag's pinned focusOwnerId), else the one
    // with the most land touching yours, else the one with the most land in sight.
    const houses = seen.filter((t) => !isInsurgent(t.ownerId!));
    const front = new Set(houses.filter(onBorder).map((t) => t.ownerId!));
    const known = [...seen, ...fogTowns].filter((t) => t.town);
    // An Insurgent town counts where a walk over your, neutral and Insurgent land reaches it.
    const road = (t: Tile): boolean => !t.ownerId || t.ownerId === state.me || state.allies.includes(t.ownerId) || isInsurgent(t.ownerId);
    const reachable = reachableTowns((tx, ty) => tileAt(state, tx, ty), flag, known.filter((t) => isInsurgent(t.ownerId!)), range, road);
    const towns = known.filter((t) => (isInsurgent(t.ownerId!) ? reachable.has(t) : front.has(t.ownerId!)));
    if (towns.length > 0) return result(nearestFirst(towns), `Marked: ${plural(towns.length, "enemy town", "enemy towns")} in reach. It attacks only their Houses on the way.`);
    const most = (tiles: Tile[]): string | undefined => {
      const counts = new Map<string, number>();
      for (const t of tiles) counts.set(t.ownerId!, (counts.get(t.ownerId!) ?? 0) + 1);
      return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];
    };
    const pinnedHolds = houseId !== undefined && (front.has(houseId) || (front.size === 0 && houses.some((t) => t.ownerId === houseId)));
    const dig = pinnedHolds ? houseId : most(houses.filter(onBorder)) ?? most(houses);
    // The server also takes Insurgent land on the way, ranked the same (digScore), so it can come first.
    const insurgents = border.filter((t) => isInsurgent(t.ownerId!));
    if (!dig) {
      return insurgents.length > 0
        ? result(deepestFirst(insurgents), "No enemy town or House land in sight. Marked: the Insurgent land it clears while it looks.")
        : result([], "No enemy town or House land in reach. The flag holds until some comes into sight.");
    }
    const digTiles = deepestFirst(border.filter((t) => t.ownerId === dig || isInsurgent(t.ownerId!)));
    return result(digTiles, digTiles.length > 0
      ? `No town in sight. Marked: where it digs into ${houseNameOf(dig)}'s land to find one.`
      : `No town in sight. The flag crosses open land toward ${houseNameOf(dig)}'s land, then digs in to find one.`,
    `No town in sight. Attacks ${houseNameOf(dig)}.`);
  }
  if (!houseId) return result([], "Pick a House to inflict losses on.", "Pick a House.");
  const name = houseNameOf(houseId);
  const house = seen.filter((t) => t.ownerId === houseId);
  const keys = house.filter((t) => t.muster?.ownerId === houseId || (t.economicStructure?.type === "RELAY_BEACON" && t.economicStructure.status === "active"));
  if (keys.length > 0) return result(nearestFirst(keys), `Marked: ${keys.length} of ${name}'s flags and beacons in sight, hit first.`);
  if (house.length === 0) return result([], `${name} has no land in sight in reach. The flag crosses open land toward it when it comes into sight.`);
  const digTiles = deepestFirst(house.filter(onBorder));
  return result(digTiles, digTiles.length > 0
    ? `None of ${name}'s flags or beacons in sight. Marked: where it digs into ${name}'s land to find them.`
    : `${name}'s land doesn't touch yours here. The flag crosses open land toward it, then digs in.`);
};

/** The tiles `order` goes after from the flag at (x, y), most wanted first. */
export const orderPreviewTiles = (state: OrderPreviewState, x: number, y: number, order: MusterOrderId | undefined, houseId: string | undefined, nowMs = Date.now()): OrderPreviewTile[] =>
  orderPreview(state, x, y, order, houseId, undefined, nowMs).tiles;

/** The panel's preview: set while it is open, then kept ORDER_PREVIEW_AFTER_SET_MS after Set orders, cleared on Cancel. */
export const setOrderPreview = (
  state: { orderPreview: OrderPreview | undefined },
  from: OrderPreviewTile,
  tiles: OrderPreviewTile[],
  until?: number,
  live?: OrderPreview["live"]
): void => {
  state.orderPreview = { from, tiles, until, live };
};

export const clearOrderPreview = (state: { orderPreview: OrderPreview | undefined }): void => {
  state.orderPreview = undefined;
};

type SelectedFlagState = OrderPreviewState & Pick<ClientState, "selected" | "tilesRevision">;

let selectedCache: { key: string; marks: OrderPreview } | undefined;

/** The order a flag is running, as the sheet names it; undefined for a flag that only stages or marches. */
const runningOrder = (tile: Tile): MusterOrderId | undefined => {
  const muster = tile.muster;
  if (!muster) return undefined;
  if (muster.mode === "HOLD") return muster.focus === "BORDER" ? "hold" : undefined;
  if (muster.mode !== "ADVANCE") return undefined;
  return muster.focus === "TOWNS" ? "towns" : muster.focus === "LOSSES" ? "losses" : "advance";
};

/** Marks for a selected flag of yours that has orders, recomputed only when the selection, its orders or the tiles change. */
const selectedFlagMarks = (state: SelectedFlagState, nowMs: number): OrderPreview | undefined => {
  const selected = state.selected;
  const tile = selected ? state.tiles.get(`${selected.x},${selected.y}`) : undefined;
  const order = tile && tile.muster?.ownerId === state.me ? runningOrder(tile) : undefined;
  if (!tile || !order) return undefined;
  const key = `${tile.x},${tile.y}|${order}|${tile.muster?.focusOwnerId ?? ""}|${state.tilesRevision}`;
  if (selectedCache?.key !== key) selectedCache = { key, marks: { from: { x: tile.x, y: tile.y }, tiles: orderPreviewTiles(state, tile.x, tile.y, order, tile.muster?.focusOwnerId, nowMs) } };
  return selectedCache.marks;
};

/** The order marks to draw now: the panel's preview while it lasts, else the selected flag's. */
export const orderPreviewMarks = (state: Partial<SelectedFlagState> & { orderPreview?: OrderPreview | undefined }, wallNowMs: number): OrderPreview | undefined => {
  const preview = state.orderPreview;
  if (preview && (preview.until === undefined || wallNowMs < preview.until)) {
    // A flag lost or disbanded with the panel open (or just after) marks nothing.
    if (state.tiles && state.tiles.get(`${preview.from.x},${preview.from.y}`)?.muster?.ownerId !== state.me) return undefined;
    const live = preview.live;
    if (live && state.tilesRevision !== undefined && live.revision !== state.tilesRevision && state.tiles && state.me && state.allies && state.activeTruces) {
      preview.tiles = orderPreviewTiles(state as OrderPreviewState, preview.from.x, preview.from.y, live.order, live.houseId, wallNowMs);
      live.revision = state.tilesRevision;
    }
    return preview;
  }
  if (!state.tiles || !state.me || !state.allies || !state.activeTruces || state.tilesRevision === undefined) return undefined;
  return selectedFlagMarks(state as SelectedFlagState, wallNowMs);
};
