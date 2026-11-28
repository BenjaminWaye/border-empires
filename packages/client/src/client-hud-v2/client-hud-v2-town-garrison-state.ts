// The open town's garrison state, for the town screen's COIN and MANPOWER CAP stats (client-hud-v2-town.ts).
import type { Tile } from "../client-types.js";
import { garrisonPlannedTileKeys, isOwnTownUngarrisoned } from "../client-town-growth/client-town-growth.js";
import type { TownGarrisonState } from "./client-hud-v2-town.js";

type GarrisonStateInput = Parameters<typeof garrisonPlannedTileKeys>[0] & { me: string };

/**
 * "none" for an own town nobody is garrisoning, "on_its_way" while a garrison is under way, undefined once it holds.
 *
 * A Garrison press shows the town SETTLED at once (optimisticPending "settle", client-optimistic-state.ts) while its
 * stored isFed is still the ungarrisoned false. The card then read "Unfed: no coin · garrison grain or fish in reach"
 * until the server's settle landed, with FOOD already allocated on the top bar (first-15 playtest round 3,
 * pt-optimiser, who built three Farm Plots on it). Until the server confirms, it reads Garrisoning… instead.
 */
export const townGarrisonState = (state: GarrisonStateInput, town: Tile): TownGarrisonState | undefined => {
  if (town.ownerId !== state.me) return undefined;
  if (town.optimisticPending === "settle") return "on_its_way";
  if (town.ownershipState !== "FRONTIER") return undefined;
  return isOwnTownUngarrisoned(town, state.me, garrisonPlannedTileKeys(state)) ? "none" : "on_its_way";
};
