// The Coin a House's regiments cost, in the live economy (rule: shared regiments/regiment-coin-upkeep.ts). It is
// counted fresh on every read (at most REGIMENT_PLAYER_MAX regiments and the House's flags) and laid over the
// cached economy snapshot, since a march or a finished training changes the bill without any tile write.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_UPKEEP_LABEL, fortCapacityAt, regimentsCoinPerMinute, regimentsPaidFor, regimentsUnpaid } from "@border-empires/shared";
import type { PlayerUpdateEconomySnapshot } from "../player-update-economy/player-update-economy.js";
import { simulationTileKey } from "../seed-state/seed-state.js";

export type RegimentCoinUpkeepDeps = {
  readonly enabled: boolean;
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly flagTileKeys: (playerId: string) => Iterable<string>;
};

export type EconomyRates = { readonly incomePerMinute: number; readonly upkeepPerMinute: { readonly gold: number } };

export type RegimentCoinUpkeep = {
  /** How many of the House's regiments cost Coin right now. */
  readonly paidFor: (player: DomainPlayer) => number;
  readonly coinPerMinute: (player: DomainPlayer) => number;
  /** The snapshot with the regiments' Coin in its upkeep; the cached one is left as it was. */
  readonly withUpkeep: (snapshot: PlayerUpdateEconomySnapshot, player: DomainPlayer) => PlayerUpdateEconomySnapshot;
  /** True when the House can't pay. `economy` (upkeep included) is only read for a House already out of Coin. */
  readonly unpaid: (player: DomainPlayer, economy: () => EconomyRates) => boolean;
};

type GoldUpkeepRows = {
  upkeepPerMinute: { gold: number };
  upkeepLastTick: { gold: { contributors: { label: string; amountPerMinute: number; count: number }[] } };
  economyBreakdown: { GOLD: { sinks: { label: string; amountPerMinute: number; count: number }[] } };
};

/** A copy of `snapshot` with a Regiments row of `coinPerMinute` in its Coin upkeep. */
export const withRegimentUpkeepLine = <T extends GoldUpkeepRows>(snapshot: T, coinPerMinute: number, count: number): T => {
  if (coinPerMinute <= 0) return snapshot;
  const row = { label: REGIMENT_UPKEEP_LABEL, amountPerMinute: coinPerMinute, count };
  const { GOLD } = snapshot.economyBreakdown;
  return {
    ...snapshot,
    upkeepPerMinute: { ...snapshot.upkeepPerMinute, gold: snapshot.upkeepPerMinute.gold + coinPerMinute },
    upkeepLastTick: { ...snapshot.upkeepLastTick, gold: { ...snapshot.upkeepLastTick.gold, contributors: [...snapshot.upkeepLastTick.gold.contributors, row] } },
    economyBreakdown: { ...snapshot.economyBreakdown, GOLD: { ...GOLD, sinks: [...GOLD.sinks, row] } }
  };
};

export const createRegimentCoinUpkeep = (deps: RegimentCoinUpkeepDeps): RegimentCoinUpkeep => {
  const paidFor = (player: DomainPlayer): number => {
    if (!deps.enabled) return 0;
    const tiles = deps.tiles();
    let onFlags = 0;
    for (const key of deps.flagTileKeys(player.id)) onFlags += tiles.get(key)?.muster?.regiments?.length ?? 0;
    return regimentsPaidFor(player.regiments, onFlags, (x, y) => {
      const home = tiles.get(simulationTileKey(x, y));
      return home ? fortCapacityAt(home, player.id) : 0;
    });
  };
  const coinPerMinute = (player: DomainPlayer): number => regimentsCoinPerMinute(paidFor(player));
  return {
    paidFor,
    coinPerMinute,
    withUpkeep: (snapshot, player) => {
      const count = paidFor(player);
      return withRegimentUpkeepLine(snapshot, regimentsCoinPerMinute(count), count);
    },
    unpaid: (player, economy) => {
      const coin = player.points ?? 0;
      if (coin >= 1) return false;
      const regimentCoinPerMinute = coinPerMinute(player);
      if (regimentCoinPerMinute <= 0) return false;
      const { incomePerMinute, upkeepPerMinute } = economy();
      return regimentsUnpaid({ coin, incomePerMinute, upkeepPerMinute: upkeepPerMinute.gold, regimentCoinPerMinute });
    }
  };
};
