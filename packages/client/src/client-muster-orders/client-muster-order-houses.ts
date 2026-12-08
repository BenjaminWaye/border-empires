// The Houses an Inflict losses order can name for a flag: owners of land the player can see within the
// flag's reach, not the player, an ally, a House at truce, or Insurgents. The server checks the same
// reach and visibility before the flag attacks (apps/simulation/src/runtime-muster-tick/muster-order-targets.ts).
import { MUSTER_ADVANCE_RANGE_STEPS, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";

export type OrderHouse = { id: string; name: string };

type HouseState = Pick<ClientState, "me" | "meName" | "tiles" | "allies" | "activeTruces" | "playerNames" | "leaderboard">;

export const housesInFlagReach = (state: HouseState, x: number, y: number, nowMs = Date.now()): OrderHouse[] => {
  const seen = new Set<string>();
  const out: OrderHouse[] = [];
  const truced = new Set(state.activeTruces.filter((t) => t.endsAt > nowMs).map((t) => t.otherPlayerId));
  for (let dy = -MUSTER_ADVANCE_RANGE_STEPS; dy <= MUSTER_ADVANCE_RANGE_STEPS; dy += 1) {
    for (let dx = -MUSTER_ADVANCE_RANGE_STEPS; dx <= MUSTER_ADVANCE_RANGE_STEPS; dx += 1) {
      const tile = state.tiles.get(`${wrapX(x + dx, WORLD_WIDTH)},${wrapY(y + dy, WORLD_HEIGHT)}`);
      const owner = tile?.ownerId;
      if (!tile || tile.fogged || !owner || seen.has(owner)) continue;
      seen.add(owner);
      if (owner === state.me || owner.startsWith("barbarian") || state.allies.includes(owner) || truced.has(owner)) continue;
      out.push({ id: owner, name: playerDisplayNameForOwnerFromState(state, owner) ?? "Unknown House" });
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
};
