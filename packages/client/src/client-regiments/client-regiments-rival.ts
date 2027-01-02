// Which way the nearest rival House lies, from the REGIMENTS push (sim regiment-nearest-rival.ts): an army with no enemy in
// reach had nowhere to go, with a rival 11 tiles off that nobody had scouted (six-player playtest 2027-01-04, pt-warlord,
// pt-predator, pt-oldphone). A direction and a distance, never the place.
import { MUSTER_MARCH_MAX_DISTANCE_TILES, musterMarchDistanceTiles, type NearestRival } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { houseDirection } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { clientRegiments } from "./client-regiments-state.js";

const tilesAway = (tiles: number): string => `${tiles} tile${tiles === 1 ? "" : "s"}`;

type RivalState = Partial<Pick<ClientState, "playerNames" | "allies">>;

/**
 * "House Konrad, 11 tiles northeast of your border"; "" when none is known, or it has become an ally. With `town`, also
 * from where on the border and the way to its nearest town: "… at (12, 50). Nearest town: 19 tiles east".
 */
export const nearestRivalText = (state: RivalState, detail?: "town"): string => {
  const rival = clientRegiments()?.nearestRival;
  if (!rival || state.allies?.includes(rival.playerId)) return "";
  const name = state.playerNames?.get(rival.playerId) ?? rival.name ?? "A rival";
  if (rival.overWater) return `${name}, to the ${rival.direction} across water`;
  if (rival.crossing) return `${name}, ${tilesAway(rival.tiles)} by dock, to the ${rival.direction}`;
  const from = detail && rival.from ? ` at (${rival.from.x}, ${rival.from.y})` : "";
  const town = detail && rival.town ? `. Nearest town: ${rival.town.tiles} tile${rival.town.tiles === 1 ? "" : "s"} ${rival.town.direction}` : "";
  return `${name}, ${rival.tiles} tile${rival.tiles === 1 ? "" : "s"} ${rival.direction} of your border${from}${town}`;
};

/** The House whose "March on them" opened the Regiments page: its next step is about them until the page closes. */
let marchRivalId: string | undefined;
export const marchRival = (): string | undefined => marchRivalId;
export const setMarchRival = (playerId: string | undefined): void => void (marchRivalId = playerId);

/** The same rival in parts, for the Regiments screen; undefined when none is known, or it has become an ally. */
export const nearestRival = (state: RivalState): (NearestRival & { name: string }) | undefined => {
  const rival = clientRegiments()?.nearestRival;
  return rival && !state.allies?.includes(rival.playerId) ? { ...rival, name: state.playerNames?.get(rival.playerId) ?? rival.name ?? "A rival" } : undefined;
};

/**
 * A stage of the way to the nearest rival that a march from `from` can be sent at, with the rival's name; undefined when
 * there is none in range. Three players beat the only camp in reach and sent the army home (six-player playtest round 18).
 */
export const rivalStage = (state: RivalState, from: { x: number; y: number }): { x: number; y: number; tiles: number; name: string; whole: number } | undefined => {
  const rival = nearestRival(state);
  if (!rival?.toward) return undefined;
  const tiles = musterMarchDistanceTiles(from.x, from.y, rival.toward.x, rival.toward.y);
  return tiles > 0 && tiles <= MUSTER_MARCH_MAX_DISTANCE_TILES ? { ...rival.toward, tiles, name: rival.name, whole: wholeWay(rival, tiles) } : undefined;
};

/** The way to the rival through the stage's end, that stage being `tiles` long. */
const wholeWay = (rival: NearestRival, tiles: number): number => {
  const walked = rival.from && rival.toward && !rival.crossing ? musterMarchDistanceTiles(rival.from.x, rival.from.y, rival.toward.x, rival.toward.y) : tiles;
  return Math.max(tiles + 1, tiles + rival.tiles - walked);
};

/** "Towards House Lanternholt" for a march that ends at its stage: the card was titled "March to (230, 299)" (round 20, pt-warlord). */
export const rivalStageName = (state: RivalState, target: { x: number; y: number }): string | undefined => {
  const rival = nearestRival(state);
  return rival?.toward?.x === target.x && rival.toward.y === target.y ? `Towards ${rival.name}` : undefined;
};

/** Farther than a march goes: "scout that way" sent a player's drones to the end of their range, with the rival 53 tiles off (six-player playtest 2027-01-07, pt-predator). */
export const nearestRivalTooFar = (): boolean => (clientRegiments()?.nearestRival?.tiles ?? 0) > MUSTER_MARCH_MAX_DISTANCE_TILES && !clientRegiments()?.nearestRival?.overWater;


/**
 * Where a House whose land isn't on the map lies, for its profile: "11 tiles northeast of your border" for the nearest
 * rival, else the direction it told itself. "Nothing said how far away they are" (six-player playtest 2027-01-05, pt-warlord).
 */
export const unseenHouseWhere = (houseId: string): string => {
  const rival = clientRegiments()?.nearestRival;
  if (rival?.playerId === houseId && rival.crossing) return `${tilesAway(rival.tiles)} by dock, to the ${rival.direction}`;
  if (rival?.playerId === houseId) return rival.overWater ? `To the ${rival.direction} across water` : `${rival.tiles} tile${rival.tiles === 1 ? "" : "s"} ${rival.direction} of your border`;
  const direction = houseDirection(houseId);
  return direction ? `Somewhere to the ${direction}` : "";
};
