// How many tiles a Charter of Passage's road still lacks. A road that looks finished on the map can miss one tile
// under a name label, and the card said only "No unbroken road yet" (fast playtest run 14, pt-oldphone). It counts
// the tiles, never says where they are (owner rule: no pointing players to places). The server decides whether the
// road is held (house-charge-held.ts); this is the same walk, docks' sea lanes included, over the land the player has explored.
//
// Cached for the last map the panel drew. Derived only, never persisted (docs/agents/state-and-persistence-discipline.md).
import { WORLD_HEIGHT, WORLD_WIDTH, type HouseChargeView } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";

type RoadState = Pick<ClientState, "tiles" | "me"> & Partial<Pick<ClientState, "tilesRevision" | "dockPairs">>;

/** Past this many missing tiles there is no road yet to speak of, and the walk stops. */
export const ROAD_GAP_MAX = 20;
const ROAD_TOWN_TIERS: ReadonlySet<string> = new Set(["TOWN", "CITY", "GREAT_CITY", "METROPOLIS"]);
const keyOf = (targetKey: string): string => targetKey.slice(targetKey.indexOf(":") + 1);

/** Fewest tiles to garrison between the two held towns, or undefined when there is no such count to give. */
export const charterRoadGap = (charge: HouseChargeView, state: RoadState, width = WORLD_WIDTH, height = WORLD_HEIGHT): number | undefined => {
  const [first, second] = charge.targets;
  if (charge.kind !== "CHARTER" || charge.held || charge.crossWater || !first || !second) return undefined;
  const garrisoned = (key: string): boolean => {
    const tile = state.tiles.get(key);
    return tile?.terrain === "LAND" && tile.ownerId === state.me && tile.ownershipState === "SETTLED";
  };
  const from = keyOf(first.key);
  const to = keyOf(second.key);
  for (const end of [from, to]) if (!garrisoned(end) || !ROAD_TOWN_TIERS.has(state.tiles.get(end)?.town?.populationTier ?? "")) return undefined;
  const lanes = new Map<string, string[]>();
  for (const { ax, ay, bx, by } of state.dockPairs ?? []) {
    const [a, b] = [`${ax},${ay}`, `${bx},${by}`];
    lanes.set(a, [...(lanes.get(a) ?? []), b]);
    lanes.set(b, [...(lanes.get(b) ?? []), a]);
  }
  const seen = new Set<string>();
  let reached = [from];
  for (let missing = 0; missing <= ROAD_GAP_MAX && reached.length > 0; missing += 1) {
    const next: string[] = [];
    // `reached` grows while garrisoned land goes on; every other known land tile waits for the next count.
    for (let index = 0; index < reached.length; index += 1) {
      const key = reached[index]!;
      if (seen.has(key)) continue;
      seen.add(key);
      if (key === to) return missing > 0 ? missing : undefined;
      const tile = state.tiles.get(key)!;
      const around = [...(lanes.get(key) ?? [])];
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) around.push(`${(tile.x + dx + width) % width},${(tile.y + dy + height) % height}`);
      for (const near of around) {
        if (seen.has(near) || state.tiles.get(near)?.terrain !== "LAND") continue;
        (garrisoned(near) ? reached : next).push(near);
      }
    }
    reached = next;
  }
  return undefined;
};

let cached: { tiles: ClientState["tiles"]; revision: number; charge: HouseChargeView; gap: number | undefined } | undefined;

/** "1 tile of the road is not garrisoned." for a kept Charter close to done, else undefined. */
export const charterRoadGapHint = (charge: HouseChargeView, state: RoadState): string | undefined => {
  if (!charge.kept || charge.kind !== "CHARTER") return undefined;
  const revision = state.tilesRevision;
  let gap: number | undefined;
  if (revision !== undefined && cached?.tiles === state.tiles && cached.revision === revision && cached.charge.id === charge.id && cached.charge.held === charge.held) gap = cached.gap;
  else {
    gap = charterRoadGap(charge, state);
    if (revision !== undefined) cached = { tiles: state.tiles, revision, charge, gap };
  }
  return gap === undefined ? undefined : `${gap} ${gap === 1 ? "tile of the road is" : "tiles of the road are"} not garrisoned.`;
};
