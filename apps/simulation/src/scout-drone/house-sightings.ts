import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { AI_ENVOY_MAX_SHOWN, compassDirection, HOUSES_SAW_YOU_MESSAGE_TYPE, WORLD_HEIGHT, WORLD_WIDTH, type CompassDirection, type HousesSawYouPayload } from "@border-empires/shared";
import type { CommandEnvelope } from "@border-empires/sim-protocol";
import { isAiControlledActor } from "../runtime-player-factory.js";
import { isPlanetaryDefenseId } from "./scout-drone-worlds.js";

// First contact from the other side (owner decision 2026-12-27): when another House sees a player's land first, its
// first-contact card comes to that player. This records who has seen whom (`seenByHouseIds`, in every snapshot) and
// tells the player's client, which asks the gateway for the card as it does for a House it sees itself. The message
// names no place, only which way that House's base lies (owner decision 2026-12-30), and any House that sees the land counts, human or AI, so it says neither where nor what they are.
//
// A House sees land two ways: a tile comes into its sight (every coverage 0→1 edge), or a tile already in its sight
// becomes the player's. Nothing counts before the runtime is armed (the first tick): boot rebuilds all coverage, and
// Houses that saw each other before this shipped must not all send a card at once.

export const HOUSE_SIGHTING_OUTCOMES = ["noted", "list_full"] as const;
type HouseSightingOutcome = (typeof HOUSE_SIGHTING_OUTCOMES)[number];
const totals: Record<HouseSightingOutcome, number> = { noted: 0, list_full: 0 };

/** Lines for /metrics; monotonic across a runtime rebuild. */
export const renderHouseSightingPrometheusLines = (): string[] => [
  "# TYPE sim_house_sighting_total counter",
  ...HOUSE_SIGHTING_OUTCOMES.map((outcome) => `sim_house_sighting_total{outcome="${outcome}"} ${totals[outcome]}`)
];

export type HouseSightingsDeps = {
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly players: () => ReadonlyMap<string, DomainPlayer>;
  readonly afcTileKeys: (playerId: string) => Iterable<string>;
  readonly isVisible: (playerId: string, x: number, y: number) => boolean;
  readonly emitPlayerMessage: (command: Pick<CommandEnvelope, "commandId" | "playerId">, payload: Record<string, unknown>) => void;
  readonly isPlayerSubscribed?: (playerId: string) => boolean;
};

export type HouseSightings = {
  readonly arm: () => void;
  /** A tile entered `viewerId`'s sight. */
  readonly onTileSighted: (viewerId: string, tileKey: string) => void;
  /** A tile changed hands to `ownerId`. */
  readonly onTileOwned: (ownerId: string, tileKey: string) => void;
  /** Live subscribe: every House that has seen the player, so a card due while they were away still comes. */
  readonly sendTo: (playerId: string) => void;
};

export const createHouseSightings = (deps: HouseSightingsDeps): HouseSightings => {
  let armed = false;

  const baseOf = (playerId: string): DomainTileState | undefined => {
    for (const key of deps.afcTileKeys(playerId)) {
      const tile = deps.tiles().get(key);
      if (tile?.afc) return tile;
    }
    return undefined;
  };

  const directionsFor = (player: DomainPlayer, houseIds: readonly string[]): Record<string, CompassDirection> => {
    const home = baseOf(player.id);
    const out: Record<string, CompassDirection> = {};
    if (!home) return out;
    for (const id of houseIds) {
      const base = baseOf(id);
      const direction = base && compassDirection(home, base, WORLD_WIDTH, WORLD_HEIGHT);
      if (direction) out[id] = direction;
    }
    return out;
  };

  /** The whole list each time: the gateway replays the latest message to a second tab or a quick reconnect. */
  const send = (player: DomainPlayer): void => {
    // A House knocked off the planet sends no envoys until it lands again.
    const houseIds = (player.seenByHouseIds ?? []).filter((id) => {
      const house = deps.players().get(id);
      return house !== undefined && house.knockOut === undefined;
    });
    if (houseIds.length === 0) return;
    const directions = directionsFor(player, houseIds);
    const payload: HousesSawYouPayload = { type: HOUSES_SAW_YOU_MESSAGE_TYPE, houseIds, ...(Object.keys(directions).length > 0 ? { directions } : {}) };
    deps.emitPlayerMessage({ commandId: `houses-saw-you:${player.id}`, playerId: player.id }, payload);
  };

  /** Only a human player gets cards: an AI's own envoys are the gateway's business. */
  const cardReceiver = (playerId: string): DomainPlayer | undefined => {
    const player = deps.players().get(playerId);
    return player && !isAiControlledActor(playerId, player.isAi) ? player : undefined;
  };

  const note = (viewerId: string, seen: DomainPlayer): void => {
    if (viewerId === seen.id || isPlanetaryDefenseId(viewerId) || seen.allies.has(viewerId)) return;
    const known = seen.seenByHouseIds ?? [];
    if (known.includes(viewerId)) return;
    if (known.length >= AI_ENVOY_MAX_SHOWN) {
      totals.list_full += 1;
      return;
    }
    seen.seenByHouseIds = [...known, viewerId];
    totals.noted += 1;
    if (deps.isPlayerSubscribed?.(seen.id) ?? true) send(seen);
  };

  return {
    arm: () => { armed = true; },
    onTileSighted: (viewerId, tileKey) => {
      // Hot path: every coverage edge of every House.
      if (!armed) return;
      const ownerId = deps.tiles().get(tileKey)?.ownerId;
      if (!ownerId || ownerId === viewerId) return;
      const seen = cardReceiver(ownerId);
      if (seen) note(viewerId, seen);
    },
    onTileOwned: (ownerId, tileKey) => {
      if (!armed) return;
      const seen = cardReceiver(ownerId);
      const tile = seen && deps.tiles().get(tileKey);
      if (!seen || !tile) return;
      for (const viewerId of deps.players().keys()) {
        if (viewerId !== ownerId && !seen.seenByHouseIds?.includes(viewerId) && deps.isVisible(viewerId, tile.x, tile.y)) note(viewerId, seen);
      }
    },
    sendTo: (playerId) => {
      const player = cardReceiver(playerId);
      if (player) send(player);
    }
  };
};
