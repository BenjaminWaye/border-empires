import { EXPAND_MANPOWER_COST, MANPOWER_BASE_CAP, MANPOWER_BASE_REGEN_PER_MINUTE, SETTLE_MANPOWER_COST, type ExpandPriceAnchor } from "@border-empires/shared";

type ManpowerModifier = { label: string; amount: number; note?: string };

export type ManpowerState = {
  manpower: number;
  manpowerCap: number;
  manpowerRegenPerMinute: number;
  logisticsThroughputPerMinute: number;
  /** EXPAND's base price (the cheapest claim); price a specific tile with expandManpowerCostForTarget. */
  expandManpowerCost: number;
  /** Settled towns, AFCs and docks a distance surcharge on EXPAND would be measured from; there is none now. */
  expandPriceAnchors: ExpandPriceAnchor[];
  /** Scales EXPAND's price (Expansion Doctrine halves it). */
  expandDistanceCostMult: number;
  settleManpowerCost: number;
  /** Lifetime instant (0 ms) garrisons the player has left; real value arrives via PLAYER_UPDATE. */
  instantGarrisonsRemaining: number;
  manpowerBreakdown: { cap: ManpowerModifier[]; regen: ManpowerModifier[]; biotaTowns?: import("@border-empires/sim-protocol").BiotaTownStatus[] };
  nextManpowerBatchAmount: number | undefined;
  /** Client clock when nextManpowerBatchAmount arrived; the amount is stale once a refill boundary passes after it. */
  nextManpowerBatchAmountAt: number | undefined;
  /** Client clock when the server last sent the manpower pool (INIT or PLAYER_UPDATE); undefined before the first. */
  manpowerSyncedAt: number | undefined;
  /** Dev-queue tiles whose manpower the server already holds (PLAYER_UPDATE devQueue `manpowerReserved`). */
  devQueueManpowerReservedTileKeys: Set<string>;
};

export const createInitialManpowerState = (): ManpowerState => ({
  manpower: MANPOWER_BASE_CAP,
  manpowerCap: MANPOWER_BASE_CAP,
  manpowerRegenPerMinute: MANPOWER_BASE_REGEN_PER_MINUTE,
  logisticsThroughputPerMinute: MANPOWER_BASE_REGEN_PER_MINUTE,
  expandManpowerCost: EXPAND_MANPOWER_COST, // base EXPAND price; real value arrives via PLAYER_UPDATE
  expandPriceAnchors: [], // no anchors = base price everywhere until PLAYER_UPDATE sends them
  expandDistanceCostMult: 1,
  settleManpowerCost: SETTLE_MANPOWER_COST, // garrison price after Expansion Doctrine; real value arrives via PLAYER_UPDATE
  instantGarrisonsRemaining: 0, // assume timed until the server says otherwise, so the client never under-predicts
  manpowerBreakdown: {
    cap: [{ label: "Base", amount: MANPOWER_BASE_CAP }],
    regen: [{ label: "Base", amount: MANPOWER_BASE_REGEN_PER_MINUTE }]
  },
  nextManpowerBatchAmount: undefined,
  nextManpowerBatchAmountAt: undefined,
  manpowerSyncedAt: undefined,
  devQueueManpowerReservedTileKeys: new Set<string>()
});
