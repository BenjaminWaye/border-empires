// Which way the nearest rival House lies, from the REGIMENTS push (sim regiment-nearest-rival.ts): an army with no enemy in
// reach had nowhere to go, with a rival 11 tiles off that nobody had scouted (six-player playtest 2027-01-04, pt-warlord,
// pt-predator, pt-oldphone). A direction and a distance, never the place.
import type { ClientState } from "../client-state/client-state.js";
import { houseDirection } from "../client-ai-envoy/client-ai-envoy-contact.js";
import { clientRegiments } from "./client-regiments-state.js";

type RivalState = Partial<Pick<ClientState, "playerNames" | "allies">>;

/** "House Konrad, 11 tiles northeast of your border"; "" when none is known, or it has become an ally. */
export const nearestRivalText = (state: RivalState): string => {
  const rival = clientRegiments()?.nearestRival;
  if (!rival || state.allies?.includes(rival.playerId)) return "";
  const name = state.playerNames?.get(rival.playerId) ?? rival.name ?? "A rival";
  return rival.overWater ? `${name}, to the ${rival.direction} across water` : `${name}, ${rival.tiles} tile${rival.tiles === 1 ? "" : "s"} ${rival.direction} of your border`;
};

/**
 * Where a House whose land isn't on the map lies, for its profile: "11 tiles northeast of your border" for the nearest
 * rival, else the direction it told itself. "Nothing said how far away they are" (six-player playtest 2027-01-05, pt-warlord).
 */
export const unseenHouseWhere = (houseId: string): string => {
  const rival = clientRegiments()?.nearestRival;
  if (rival?.playerId === houseId) return rival.overWater ? `To the ${rival.direction} across water` : `${rival.tiles} tile${rival.tiles === 1 ? "" : "s"} ${rival.direction} of your border`;
  const direction = houseDirection(houseId);
  return direction ? `Somewhere to the ${direction}` : "";
};
