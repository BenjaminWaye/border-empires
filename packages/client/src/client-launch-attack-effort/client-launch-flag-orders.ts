// Orders for the flag a Launch Attack raises (owner feedback 2026-12-08: "when doing launch attack when
// there is no flag there should be an option to do orders"). The launch sheet's "Then the flag" row picks
// what the new flag does once the attack has gone out: Stay (stage only, as before), Hold the border,
// Clear nearby, Take towns, or Inflict losses on the attacked House.
//
// The choice travels like the flag spot (client-muster-flag-plan.ts): recorded per target on Attack,
// bound to the flag's tile when parkOrReuseMusterFlagForAttack raises it, and sent as the flag's orders
// (sendMusterOrders, the Orders sheet's SET_MUSTER) once that flag exists and has no attack of yours still
// waiting on it, so the orders never race the attack the player launched. A launch that reuses a flag
// already near drops it: that flag's orders are the player's to change in its Orders sheet.
import { MUSTER_ATTACK_COST } from "@border-empires/shared";
import type { EffortSheetFlagOrders } from "../client-effort-confirm-sheet/client-effort-flag-order-section.js";
import { advanceSupplyTradeWarning, confirmSupplyTradeEnd } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import type { MusterOrderId } from "../client-muster-orders/client-muster-orders-sheet.js";
import { sendMusterOrders } from "../client-muster-orders/client-muster-orders-send.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type LaunchFlagOrder = { order: MusterOrderId; houseId?: string | undefined; houseName?: string | undefined };
export type LaunchFlagOrdersEntry = LaunchFlagOrder & { setAt: number };
type OrdersState = { launchFlagOrders: Map<string, LaunchFlagOrdersEntry> };

// Same bounds as the flag-spot plan: outlives a queued attack reaching its park step and its flag filling.
export const LAUNCH_FLAG_ORDERS_TTL_MS = 10 * 60 * 1000;
export const LAUNCH_FLAG_ORDERS_MAX_ENTRIES = 64;

const targetEntryKey = (x: number, y: number): string => `target:${x},${y}`;
const flagEntryKey = (flagKey: string): string => `flag:${flagKey}`;

const put = (state: OrdersState, key: string, order: LaunchFlagOrder, now: number): void => {
  state.launchFlagOrders.delete(key); // re-insert so Map order stays oldest-first for eviction
  state.launchFlagOrders.set(key, { ...order, setAt: now });
  for (const [entryKey, entry] of state.launchFlagOrders) {
    if (state.launchFlagOrders.size <= LAUNCH_FLAG_ORDERS_MAX_ENTRIES && now - entry.setAt <= LAUNCH_FLAG_ORDERS_TTL_MS) break;
    state.launchFlagOrders.delete(entryKey);
  }
};

const isInsurgent = (ownerId: string | undefined): boolean => !ownerId || ownerId.startsWith("barbarian");

/**
 * The sheet row for a launch that raises a new flag. `target` names the House for Inflict losses (none
 * for an Insurgent or neutral target). `apply` records the pick for `targets` on Attack; Stay records
 * nothing, so the flag stages only, as before this row existed.
 */
export const launchFlagOrdersRow = (
  state: Pick<ClientState, "me" | "meName" | "playerNames" | "leaderboard" | "launchFlagOrders">,
  targets: readonly Tile[],
  target: Tile | undefined
): { sheet: EffortSheetFlagOrders; apply: () => void } => {
  const houseId = target && !isInsurgent(target.ownerId) && target.ownerId !== state.me ? target.ownerId : undefined;
  const houseName = houseId ? playerDisplayNameForOwnerFromState(state, houseId) ?? "that House" : undefined;
  const choices: EffortSheetFlagOrders["choices"] = [
    { id: "stay", label: "Stay", hint: "The flag keeps its manpower staged and attacks nothing on its own." },
    { id: "hold", label: "Hold border", hint: "The flag retakes enemy frontier that creeps next to it. Never attacks settled land." },
    { id: "advance", label: "Clear nearby", hint: "The flag attacks Insurgents and enemies in reach, nearest first, then holds." },
    { id: "towns", label: "Take towns", hint: "The flag pushes on toward enemy towns, digging into the House's land to find one." },
    ...(houseId ? [{ id: "losses" as const, label: "Inflict losses", hint: `The flag keeps hitting ${houseName}: its flags, relay beacons and supply lines first.` }] : [])
  ];
  let selected = 0;
  return {
    sheet: { choices, selected, onSelect: (index) => (selected = index) },
    apply: () => {
      const order = choices[selected]?.id ?? "stay";
      const now = Date.now();
      for (const t of targets) {
        state.launchFlagOrders.delete(targetEntryKey(t.x, t.y));
        if (order !== "stay") put(state, targetEntryKey(t.x, t.y), { order, ...(order === "losses" ? { houseId, houseName } : {}) }, now);
      }
    }
  };
};

/**
 * Called where a parked attack on `target` picks its flag: binds the launch's orders to a flag it is
 * raising at `flagKey`, or drops them when it reuses a flag (`raisingNew` false). Read once either way.
 */
export const bindLaunchFlagOrders = (state: OrdersState, target: { x: number; y: number }, flagKey: string, raisingNew: boolean, now = Date.now()): void => {
  const entry = state.launchFlagOrders.get(targetEntryKey(target.x, target.y));
  if (!entry) return;
  state.launchFlagOrders.delete(targetEntryKey(target.x, target.y));
  if (raisingNew && now - entry.setAt <= LAUNCH_FLAG_ORDERS_TTL_MS) put(state, flagEntryKey(flagKey), entry, now);
};

type FlushState = Pick<ClientState, "tiles" | "me" | "pendingMusterAttacks" | "launchFlagOrders"> & Parameters<typeof advanceSupplyTradeWarning>[0];

/**
 * Sends each raised flag's launch orders once the flag is up and no attack of yours waits on it any more.
 * Run after the pending muster attacks are processed (processPendingMusterAttacksWithFlagOrders).
 */
export const flushLaunchFlagOrders = (
  state: FlushState,
  deps: { sendGameMessage: (payload: unknown) => boolean; pushFeed: (message: string, type?: "combat", severity?: "info" | "warn") => void },
  now = Date.now()
): void => {
  for (const [key, entry] of [...state.launchFlagOrders]) {
    if (!key.startsWith("flag:")) continue;
    if (now - entry.setAt > LAUNCH_FLAG_ORDERS_TTL_MS) {
      state.launchFlagOrders.delete(key);
      continue;
    }
    const flagKey = key.slice("flag:".length);
    const muster = state.tiles.get(flagKey)?.muster;
    if (muster?.ownerId !== state.me || state.pendingMusterAttacks.some((p) => p.musterTileKey === flagKey)) continue;
    state.launchFlagOrders.delete(key);
    const [x, y] = flagKey.split(",").map(Number) as [number, number];
    const choice = { order: entry.order, commitManpower: muster.commitManpower ?? MUSTER_ATTACK_COST, houseId: entry.houseId, spendCap: 0 };
    const houses = entry.houseId ? [{ id: entry.houseId, name: entry.houseName ?? "that House" }] : [];
    sendMusterOrders(choice, x, y, houses, {
      sendGameMessage: deps.sendGameMessage,
      pushFeed: (message) => deps.pushFeed(message, "combat", "info"),
      // Auto-attacks end supply trades with Houses in the flag's reach: the same confirm the Orders sheet uses.
      confirmAttack: (proceed) => confirmSupplyTradeEnd(advanceSupplyTradeWarning(state, x, y), "Advance", proceed),
      onAttackOrderSent: () => undefined
    });
  }
};
