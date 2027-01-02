// Training a regiment from the Build list (owner 2026-12-23: "under Build
// military", and orders queue). The tile view adds one "Regiment" row in the
// Military tab of your towns' and AFCs' Build lists; its Place sends
// TRAIN_REGIMENT. Training queues on the server (regimentQueueEnd), so Place can
// be pressed again while one trains, up to the home's capacity. No local
// change: the Regiments card updates from the server's REGIMENTS push.
import { REGIMENT_COIN_PER_DAY, REGIMENT_GARRISON_RADIUS_TILES, REGIMENT_SIZE, REGIMENT_TRAIN_MS, homedRegimentCount, regimentHomeAt, regimentHomeIdleReason, regimentHomePlace } from "@border-empires/shared";
import { ownFlagRegiments } from "./client-regiments-on-flag.js";
import { assignedTownForSupportTile } from "../client-support-structures/client-support-structures.js";
import type { Tile, TileActionDef } from "../client-types.js";
import { noteTrainPress } from "./client-regiments-training-now.js";
import { clientRegiments } from "./client-regiments-state.js";

export const TRAIN_REGIMENT_ACTION = "train_regiment" as const;

const trainLabel = `${Math.max(1, Math.round(REGIMENT_TRAIN_MS / 60_000))} min`;

type RegimentRowTile = Parameters<typeof regimentHomeAt>[0] & { x: number; y: number };

/**
 * The Build list's Regiment row for one of your towns, AFCs or forts, or for a support tile, whose row trains in its
 * town (playtest 2026-12-27: a tap on the town's name can land on one, and "Train one in Build ▸ Military" led to a
 * list without the row). None for any other tile or while the feature is off.
 */
export const regimentBuildActions = (clicked: RegimentRowTile, state: { me: string; manpower?: number; tiles?: ReadonlyMap<string, Tile> }): TileActionDef[] => {
  const store = clientRegiments();
  const town = store && !regimentHomeAt(clicked, state.me) && clicked.ownerId === state.me && clicked.ownershipState === "SETTLED" && state.tiles
    ? assignedTownForSupportTile(state.tiles, clicked as Tile, state.me)
    : undefined;
  const tile: RegimentRowTile = town ?? clicked;
  const home = regimentHomeAt(tile, state.me);
  if (!store || !home) return [];
  // Its regiments on flags count too (they come home on Disband).
  const here = homedRegimentCount(store.regiments, ownFlagRegiments({ me: state.me, ...(state.tiles ? { tiles: state.tiles } : {}) }), tile.x, tile.y);
  const place = regimentHomePlace(home.kind);
  const why =
    home.capacity <= 0 ? "Grow to a Town to raise regiments"
    : !home.active ? regimentHomeIdleReason(home.kind)
    : here >= home.capacity ? `${place.charAt(0).toUpperCase()}${place.slice(1)} is full · ${here} of ${home.capacity}`
    : (state.manpower ?? 0) < REGIMENT_SIZE ? `Needs ${REGIMENT_SIZE} manpower`
    : "";
  return [{
    id: TRAIN_REGIMENT_ACTION,
    label: "Regiment",
    cost: `${REGIMENT_SIZE} manpower · ${trainLabel} · ${home.kind === "fort" ? "no Coin in a fort" : `${REGIMENT_COIN_PER_DAY} Coin/day`}`,
    detail: `${here} of ${home.capacity} here${town ? " in the town" : ""}. Defends garrisoned land within ${REGIMENT_GARRISON_RADIUS_TILES} tiles.`,
    targetKey: `${tile.x},${tile.y}`,
    ...(why ? { disabled: true, disabledReason: why } : {})
  }];
};

/** Place on the Regiment row: true when `actionId` was it (sent or not), so the caller runs no tile action. */
export const regimentBuildPlace = (
  sendGameMessage: (payload: unknown, message?: string) => boolean,
  actionId: string | undefined,
  targetKey: string | undefined
): boolean => {
  if (actionId !== TRAIN_REGIMENT_ACTION) return false;
  const [x, y] = (targetKey ?? "").split(",").map(Number);
  if (Number.isInteger(x) && Number.isInteger(y) && sendGameMessage({ type: "TRAIN_REGIMENT", x, y }, "Finish sign-in before training regiments.")) noteTrainPress(`${x},${y}`);
  return true;
};
