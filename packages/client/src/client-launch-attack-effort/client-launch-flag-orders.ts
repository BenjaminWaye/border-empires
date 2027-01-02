// Orders for the flag a Launch Attack raises (owner feedback 2026-12-08: "when doing launch attack when
// there is no flag there should be an option to do orders"). The launch sheet's "Then the flag" row picks
// what the new flag does once the attack has gone out: Stay (stage only, as before), Hold the border,
// Clear nearby, Take towns, or Inflict losses on the attacked House.
//
// The choice travels like the flag spot (client-muster-flag-plan.ts): recorded per target on Attack,
// bound to the flag's tile when parkOrReuseMusterFlagForAttack raises it, and sent as the flag's orders
// (sendMusterOrders, the Orders sheet's SET_MUSTER) by a 1 s check that runs only while a flag waits,
// once that flag exists and every attack the launch parked on it has left this client, so the orders
// never race the attacks the player launched. A launch that reuses a flag
// already near drops it: that flag's orders are the player's to change in its Orders sheet.
//
// A Launch Attack whose sheet never opened (no row: one flag spot, a low-risk fight) raises its flag with
// no orders. That flag gets a "Give orders" prompt (client-flag-orders-prompt.ts) at the same moment the
// orders would have gone out, instead (owner 2026-12-09). Picking Stay in the row asks nothing more.
import { confirmProtectionEnd } from "../client-newcomer-protection/client-newcomer-protection-confirm.js";
import { MUSTER_ATTACK_COST, MUSTER_STALE_MS } from "@border-empires/shared";
import type { EffortSheetFlagOrders } from "../client-effort-confirm-sheet/client-effort-flag-order-section.js";
import { advanceReachOwnerIds, advanceSupplyTradeWarning, confirmSupplyTradeEnd } from "../client-flag-supply-trade-confirm/client-flag-supply-trade-confirm.js";
import type { MusterOrderId } from "../client-muster-orders/client-muster-orders-sheet.js";
import { sendMusterOrders } from "../client-muster-orders/client-muster-orders-send.js";
import { playerDisplayNameForOwnerFromState } from "../client-owner-name/client-owner-name.js";
import { ownTileSiegeAt } from "../client-muster-siege/client-muster-siege.js";
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";

export type LaunchFlagOrder = { order: MusterOrderId; houseId?: string | undefined; houseName?: string | undefined };
/**
 * `targets`: on a flag entry, the launch's targets parked on that flag, whose attacks go out before the orders.
 * `prompt`: no orders were picked (the launch sheet never asked): offer the flag's Orders panel instead.
 */
export type LaunchFlagOrdersEntry = LaunchFlagOrder & { setAt: number; targets?: string[] | undefined; prompt?: true | undefined };
type OrdersState = { launchFlagOrders: Map<string, LaunchFlagOrdersEntry> };

// Same bounds as the flag-spot plan: outlives a queued attack reaching its park step and its flag filling.
export const LAUNCH_FLAG_ORDERS_TTL_MS = 10 * 60 * 1000;
export const LAUNCH_FLAG_ORDERS_MAX_ENTRIES = 64;

const targetEntryKey = (x: number, y: number): string => `target:${x},${y}`;
const flagEntryKey = (flagKey: string): string => `flag:${flagKey}`;

const put = (state: OrdersState, key: string, order: Omit<LaunchFlagOrdersEntry, "setAt">, now: number): void => {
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
 * for an Insurgent or neutral target). `apply` records the pick for `targets` on Attack. Stay sends
 * nothing (the flag stages only, as before this row existed) but is recorded, so the flag isn't prompted.
 */
export const launchFlagOrdersRow = (
  state: Pick<ClientState, "me" | "meName" | "playerNames" | "leaderboard" | "launchFlagOrders">,
  targets: readonly Tile[],
  target: Tile | undefined
): { sheet: EffortSheetFlagOrders; apply: () => void; promptForOrders: () => void } => {
  const houseId = target && !isInsurgent(target.ownerId) && target.ownerId !== state.me ? target.ownerId : undefined;
  const houseName = houseId ? playerDisplayNameForOwnerFromState(state, houseId) ?? "that House" : undefined;
  const choices: EffortSheetFlagOrders["choices"] = [
    { id: "stay", label: "Stay", hint: `Waits for your next attack, up to ${MUSTER_STALE_MS / 86_400_000} days. Attacks nothing on its own.` },
    { id: "hold", label: "Hold border", hint: "Retakes enemy frontier next to it." },
    { id: "advance", label: "Clear nearby", hint: "Attacks Insurgents and enemies in reach, then holds." },
    { id: "towns", label: "Take towns", hint: "Pushes on toward enemy towns." },
    ...(houseId ? [{ id: "losses" as const, label: "Inflict losses", hint: `Hits ${houseName}'s flags, beacons and supply lines first.` }] : [])
  ];
  let selected = 0;
  return {
    sheet: { choices, selected, onSelect: (index) => (selected = index) },
    apply: () => {
      const order = choices[selected]?.id ?? "stay";
      const now = Date.now();
      for (const t of targets) {
        state.launchFlagOrders.delete(targetEntryKey(t.x, t.y));
        put(state, targetEntryKey(t.x, t.y), { order, ...(order === "losses" ? { houseId, houseName } : {}) }, now);
      }
    },
    // The launch fired without its sheet (one flag spot, a fight that can't fail): no row was shown.
    promptForOrders: () => {
      const now = Date.now();
      for (const t of targets) put(state, targetEntryKey(t.x, t.y), { order: "stay", prompt: true }, now);
    }
  };
};

type FlushState = Pick<ClientState, "tiles" | "me" | "pendingMusterAttacks" | "launchFlagOrders" | "queuedTargetKeys" | "actionCurrent" | "deferredAttackByCommand" | "allies" | "activeTruces"> &
  Parameters<typeof advanceSupplyTradeWarning>[0] & Parameters<typeof ownTileSiegeAt>[0];
type FlushDeps = {
  sendGameMessage: (payload: unknown) => boolean;
  pushFeed: (message: string, type?: "combat", severity?: "info" | "warn") => void;
  /** Offers the Orders panel for a raised flag that got no orders (client-flag-orders-prompt.ts). */
  promptOrders?: ((x: number, y: number) => void) | undefined;
};

/** How often a flag waiting for its launch orders is checked (only while one is waiting). */
export const LAUNCH_FLAG_ORDERS_CHECK_MS = 1_000;
let flushTimer: ReturnType<typeof setInterval> | undefined;

const hasFlagEntries = (state: OrdersState): boolean => [...state.launchFlagOrders.keys()].some((key) => key.startsWith("flag:"));

const ensureFlushTimer = (state: FlushState, deps: FlushDeps): void => {
  if (flushTimer !== undefined || typeof setInterval === "undefined") return;
  flushTimer = setInterval(() => {
    flushLaunchFlagOrders(state, deps);
    if (!hasFlagEntries(state) && flushTimer !== undefined) {
      clearInterval(flushTimer);
      flushTimer = undefined;
    }
  }, LAUNCH_FLAG_ORDERS_CHECK_MS);
  // Never keeps a process alive on its own (tests, server-side rendering).
  (flushTimer as { unref?: () => void }).unref?.();
};

/**
 * Called where a parked attack on `target` picks its flag (parkOrReuseMusterFlagForAttack): binds the
 * launch's orders to the flag it is raising at `flagKey`, or to the flag an earlier target of the same
 * launch is raising there (a region launch: `joinsRaise`), and drops them when it reuses a standing flag
 * or parks no attack at all (`flagKey` undefined). Read once either way.
 */
export const bindLaunchFlagOrders = (
  state: FlushState,
  target: { x: number; y: number },
  flagKey: string | undefined,
  raising: { raisingNew: boolean; joinsRaise: boolean },
  deps: FlushDeps | undefined,
  now = Date.now()
): void => {
  const entry = state.launchFlagOrders.get(targetEntryKey(target.x, target.y));
  if (!entry) return;
  state.launchFlagOrders.delete(targetEntryKey(target.x, target.y));
  if (!flagKey || !deps || now - entry.setAt > LAUNCH_FLAG_ORDERS_TTL_MS) return;
  const existing = state.launchFlagOrders.get(flagEntryKey(flagKey));
  const targetKey = `${target.x},${target.y}`;
  if (existing && raising.joinsRaise) {
    existing.targets = [...(existing.targets ?? []), targetKey];
    return;
  }
  if (!raising.raisingNew) return;
  put(state, flagEntryKey(flagKey), { ...entry, targets: [targetKey] }, now);
  ensureFlushTimer(state, deps);
};

/** Whether the attack on `targetKey` is still on its way out of this client (parked, queued, marching or being sent). */
const attackStillLeaving = (state: FlushState, targetKey: string): boolean => {
  if (state.queuedTargetKeys.has(targetKey)) return true;
  if (state.actionCurrent && `${state.actionCurrent.x},${state.actionCurrent.y}` === targetKey) return true;
  if (state.pendingMusterAttacks.some((p) => `${p.targetX},${p.targetY}` === targetKey)) return true;
  for (const deferred of state.deferredAttackByCommand.values()) if (`${deferred.toX},${deferred.toY}` === targetKey) return true;
  return false;
};

/**
 * Sends each raised flag's launch orders once the flag is up and every attack the launch parked on it has
 * left this client, so the orders never reach the server ahead of those attacks. A flag under siege waits
 * (its attack orders would be refused). Dropped: a flag that never came up and that no attack waits on any
 * more (its raise was refused and the attack moved to another flag), an Inflict losses order on a House
 * that became an ally or truce partner, and anything past its TTL.
 */
export const flushLaunchFlagOrders = (state: FlushState, deps: FlushDeps, now = Date.now()): void => {
  for (const [key, entry] of [...state.launchFlagOrders]) {
    if (!key.startsWith("flag:")) continue;
    if (now - entry.setAt > LAUNCH_FLAG_ORDERS_TTL_MS) {
      state.launchFlagOrders.delete(key);
      continue;
    }
    const flagKey = key.slice("flag:".length);
    const muster = state.tiles.get(flagKey)?.muster;
    const waitedOn = state.pendingMusterAttacks.some((p) => p.musterTileKey === flagKey);
    if (muster?.ownerId !== state.me) {
      if (!waitedOn) state.launchFlagOrders.delete(key);
      continue;
    }
    if (waitedOn || (entry.targets ?? []).some((t) => attackStillLeaving(state, t))) continue;
    const [x, y] = flagKey.split(",").map(Number) as [number, number];
    if (entry.order !== "stay" && ownTileSiegeAt(state, x, y, now)) continue;
    state.launchFlagOrders.delete(key);
    if (entry.order === "stay") {
      // Only a flag still without orders: the player may have set some while its attack was parked.
      if (entry.prompt && muster.mode === "HOLD" && !muster.focus) deps.promptOrders?.(x, y);
      continue;
    }
    const truced = state.activeTruces.some((t) => t.otherPlayerId === entry.houseId && t.endsAt > now);
    if (entry.order === "losses" && entry.houseId && (state.allies.includes(entry.houseId) || truced)) {
      deps.pushFeed(`Flag (${x}, ${y}) holds: ${entry.houseName ?? "that House"} is no longer an enemy`, "combat", "warn");
      continue;
    }
    const choice = { order: entry.order, commitManpower: muster.commitManpower ?? MUSTER_ATTACK_COST, houseId: entry.houseId, spendCap: 0 };
    const houses = entry.houseId ? [{ id: entry.houseId, name: entry.houseName ?? "that House" }] : [];
    sendMusterOrders(choice, x, y, houses, {
      sendGameMessage: deps.sendGameMessage,
      pushFeed: (message) => deps.pushFeed(message, "combat", "info"),
      // Auto-attacks end supply trades with Houses in the flag's reach: the same confirm the Orders sheet uses.
      confirmAttack: (proceed) => confirmSupplyTradeEnd(advanceSupplyTradeWarning(state, x, y), "Advance", () => confirmProtectionEnd(state, advanceReachOwnerIds(state, x, y), "Advance", proceed)),
      onAttackOrderSent: () => undefined
    });
  }
};
