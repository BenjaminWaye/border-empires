import { describe, expect, it, vi } from "vitest";
import { MUSTER_FLAG_BASE_CAP_FLOOR, musterFlagCap } from "@border-empires/shared";
import { buildMusterActions, dispatchMusterTileAction } from "./client-muster-tile-actions.js";
import { createInitialState } from "./client-state/client-state.js";
import type { Tile } from "./client-types.js";

const stubWindowStorage = (): Map<string, string> => {
  const storage = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    }
  });
  return storage;
};

const ownTile = (overrides: Partial<Tile> = {}): Tile => ({
  x: 3,
  y: 3,
  terrain: "LAND",
  ownerId: "me",
  ...overrides
});

// A manpowerCap where 10% (100) is under MUSTER_FLAG_BASE_CAP_FLOOR (150), so
// the floor is the binding term for a default flag — keeps cap math legible.
const MANPOWER_CAP = 1_000;

describe("buildMusterActions", () => {
  it("returns nothing for a tile the player doesn't own", () => {
    stubWindowStorage();
    expect(buildMusterActions(ownTile({ ownerId: "rival" }), { me: "me", authEmail: "", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" })).toEqual([]);
  });

  it("hides the muster option on an un-mustered tile before the player has met a rival empire", () => {
    stubWindowStorage();
    expect(buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" })).toEqual([]);
  });

  it("offers Stage Muster once mustering has been unlocked this season", async () => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("a@example.com", "season-1");
    const actions = buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" });
    expect(actions.map((a) => a.id)).toEqual(["muster_hold"]);
  });

  it("re-hides Stage Muster once the season rolls over, even if unlocked last season", async () => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("a@example.com", "season-1");
    const actions = buildMusterActions(ownTile(), { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-2" });
    expect(actions).toEqual([]);
  });

  it("still shows Clear Muster for an existing flag even if never explicitly unlocked", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    expect(actions.map((a) => a.id)).toEqual(["muster_advance", "muster_march", "muster_expand_cap", "muster_clear"]);
  });

  it("offers Set Hold and March To for an ADVANCE flag", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "ADVANCE", updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    expect(actions.map((a) => a.id)).toEqual(["muster_hold", "muster_march", "muster_expand_cap", "muster_clear"]);
  });

  it("offers Change Target and Cancel March instead of the mode toggle for a MARCH flag", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "MARCH", targetX: 5, targetY: 5, updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    expect(actions.map((a) => a.id)).toEqual(["muster_march", "muster_march_cancel", "muster_expand_cap", "muster_clear"]);
    expect(actions[0]?.label).toBe("Change Target…");
  });

  it("Expand Capacity is always enabled — it's free for now, no manpower or resource cost", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    const expand = actions.find((a) => a.id === "muster_expand_cap");
    expect(expand?.disabled).toBeFalsy();
    expect(expand?.cost).toBeUndefined();
  });

  it("shows staged manpower against the default cap (the 150 floor at this pool size), and Expand Capacity's next-cap preview", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    const cap = musterFlagCap(MANPOWER_CAP, 0);
    const nextCap = musterFlagCap(MANPOWER_CAP, 1);
    expect(cap).toBe(MUSTER_FLAG_BASE_CAP_FLOOR); // 10% of 1000 is only 100, so the floor wins
    expect(nextCap).toBe(250); // floor + another 10% share per upgrade
    expect(actions.find((a) => a.id === "muster_advance")?.detail).toContain(`40/${cap}`);
    expect(actions.find((a) => a.id === "muster_expand_cap")?.detail).toContain(`${cap} to ${nextCap}`);
  });

  it("lets the default cap grow past MUSTER_FLAG_BASE_CAP_FLOOR once 10% of the manpower cap exceeds it", () => {
    stubWindowStorage();
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: 10_000, manpower: 10_000, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    expect(actions.find((a) => a.id === "muster_advance")?.detail).toContain("40/1000");
  });

  it("disables Expand Capacity once the flag's cap already equals the player's manpower cap", () => {
    stubWindowStorage();
    // capLevel high enough that musterFlagCap(MANPOWER_CAP, capLevel) is
    // already clamped to MANPOWER_CAP -- no more room to expand into.
    const actions = buildMusterActions(
      ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0, capLevel: 50 } }),
      { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
    );
    const expand = actions.find((a) => a.id === "muster_expand_cap");
    expect(expand?.disabled).toBe(true);
    expect(expand?.detail).toContain("Already at your manpower cap");
  });

  it("offers Cancel Queued Attack on a flag with a parked attack, since the badge has no button", () => {
    stubWindowStorage();
    const flag = ownTile({ muster: { ownerId: "me", amount: 40, mode: "HOLD", updatedAt: 0 } });
    const base = { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" };
    expect(buildMusterActions(flag, { ...base, pendingMusterAttacks: [] }).some((a) => a.id === "muster_cancel_queued_attack")).toBe(false);

    const parked = [{ targetX: 4, targetY: 3, fromX: 3, fromY: 3, musterTileKey: "3,3" }];
    const cancel = buildMusterActions(flag, { ...base, pendingMusterAttacks: parked }).find((a) => a.id === "muster_cancel_queued_attack");
    expect(cancel?.label).toBe("Cancel Queued Attack");
    expect(cancel?.detail).toContain("(4, 3)");
  });
});

describe("dispatchMusterTileAction muster_cancel_queued_attack", () => {
  it("drops only this flag's parked attacks and stops the fast muster watch once none are left", () => {
    const state = createInitialState();
    state.pendingMusterAttacks = [
      { targetX: 4, targetY: 3, fromX: 3, fromY: 3, musterTileKey: "3,3" },
      { targetX: 9, targetY: 9, fromX: 8, fromY: 8, musterTileKey: "8,8" }
    ];
    const sendGameMessage = vi.fn(() => true);
    const deps = { state, sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn() };

    state.attackCommitByTargetKey.set("4,3", { commitManpower: 600, setAt: Date.now() });
    expect(dispatchMusterTileAction("muster_cancel_queued_attack", ownTile(), deps)).toBe(true);
    // A cancelled attack's chosen effort mustn't ride along on a later attack on that tile.
    expect(state.attackCommitByTargetKey.has("4,3")).toBe(false);
    expect(state.pendingMusterAttacks.map((e) => e.musterTileKey)).toEqual(["8,8"]);
    expect(sendGameMessage).not.toHaveBeenCalled();

    dispatchMusterTileAction("muster_cancel_queued_attack", ownTile({ x: 8, y: 8 }), deps);
    expect(state.pendingMusterAttacks).toEqual([]);
    expect(sendGameMessage).toHaveBeenCalledWith({ type: "UNWATCH_MUSTER" });
  });
});

describe("dispatchMusterTileAction muster_advance", () => {
  const setup = () => {
    const state = createInitialState();
    state.me = "me";
    state.tiles.set("3,3", ownTile());
    state.tiles.set("5,3", { x: 5, y: 3, terrain: "LAND", ownerId: "rival", ownershipState: "SETTLED" });
    state.tiles.set("4,3", { x: 4, y: 3, terrain: "LAND" });
    const sendGameMessage = vi.fn(() => true);
    const sheets: Array<{ onConfirm: () => void }> = [];
    const deps = { state, sendGameMessage, pushFeed: vi.fn(), renderHud: vi.fn(), showSupplyTradeSheet: (options: { onConfirm: () => void }) => { sheets.push(options); return true; } };
    return { state, sendGameMessage, sheets, deps };
  };

  it("confirms ending supply trades first when a trade partner is in the flag's reach", () => {
    const { state, sendGameMessage, sheets, deps } = setup();
    state.resourceTradeAgreements = [{ id: "t", proposerId: "rival", targetId: "me", proposerGives: { FOOD: 1 }, targetGives: {}, startedAt: 1, fulfilled: true }];
    dispatchMusterTileAction("muster_advance", ownTile(), deps);
    expect(sheets).toHaveLength(1);
    expect(sendGameMessage).not.toHaveBeenCalled();
    sheets[0]!.onConfirm();
    // No DOM here, so the effort sheet falls back to sending at the floor.
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", x: 3, y: 3, mode: "ADVANCE" }));
  });

  it("goes straight to the effort step without a trade partner in reach", () => {
    const { sendGameMessage, sheets, deps } = setup();
    dispatchMusterTileAction("muster_advance", ownTile(), deps);
    expect(sheets).toHaveLength(0);
    expect(sendGameMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_MUSTER", mode: "ADVANCE" }));
  });

  // 2026-11-26 playtest: "Hunt Planetary Defense" (a plain Advance on the server since the camps) attacked a human.
  it("never offers Hunt Planetary Defense on a flag, held or advancing", () => {
    stubWindowStorage();
    for (const mode of ["HOLD", "ADVANCE"] as const) {
      const actions = buildMusterActions(
        ownTile({ muster: { ownerId: "me", amount: 40, mode, updatedAt: 0, hunt: true } }),
        { me: "me", authEmail: "a@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(), pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], tiles: new Map(), bridgeDebugSeasonId: "season-1" }
      );
      expect(actions.map((a) => a.label)).not.toContain("Hunt Planetary Defense");
    }
  });
});


describe("buildMusterActions on an ally's land", () => {
  const state = (tiles: Tile[], allies: string[]) => ({
    me: "me", allies, authEmail: "ally@example.com", manpowerCap: MANPOWER_CAP, manpower: MANPOWER_CAP, musterAmountRateByTile: new Map(), incomingAttacksByTile: new Map(),
    pendingMusterAttacks: [], dockPairs: [], musterTransitByCommand: new Map(), activeAetherBridges: [], bridgeDebugSeasonId: "season-1",
    tiles: new Map(tiles.map((tile) => [`${tile.x},${tile.y}`, tile]))
  });
  const unlock = async (): Promise<void> => {
    stubWindowStorage();
    const { markMusterUnlocked } = await import("./client-muster-unlock/client-muster-unlock-storage.js");
    markMusterUnlocked("ally@example.com", "season-1");
  };

  it("offers Stage Muster on allied land connected to the player's own", async () => {
    await unlock();
    const mine = ownTile({ x: 3, y: 3 });
    const bridge = ownTile({ x: 4, y: 3, ownerId: "ally" });
    const target = ownTile({ x: 5, y: 4, ownerId: "ally" });
    expect(buildMusterActions(target, state([mine, bridge, target], ["ally"])).map((a) => a.id)).toEqual(["muster_hold"]);
  });

  it("offers nothing on allied land cut off from the player's own", async () => {
    await unlock();
    const mine = ownTile({ x: 3, y: 3 });
    const target = ownTile({ x: 6, y: 3, ownerId: "ally" });
    expect(buildMusterActions(target, state([mine, { x: 4, y: 3, terrain: "SEA" }, target], ["ally"]))).toEqual([]);
  });

  it("offers nothing on a connected tile of a player who is not an ally", async () => {
    await unlock();
    const mine = ownTile({ x: 3, y: 3 });
    const target = ownTile({ x: 4, y: 3, ownerId: "rival" });
    expect(buildMusterActions(target, state([mine, target], []))).toEqual([]);
  });

  it("shows the player's own flag controls on allied land, and only Send Flag Home for the ally's flag on the player's land", async () => {
    await unlock();
    const flag = { ownerId: "me", amount: 10, mode: "HOLD" as const, updatedAt: 0 };
    const mine = ownTile({ x: 3, y: 3, muster: { ...flag, ownerId: "ally" } });
    const allied = ownTile({ x: 4, y: 3, ownerId: "ally", muster: flag });
    const s = state([mine, allied], ["ally"]);
    expect(buildMusterActions(allied, s).map((a) => a.id)).toContain("muster_clear");
    expect(buildMusterActions(mine, s).map((a) => [a.id, a.label])).toEqual([["muster_clear", "Send Flag Home"]]);
  });

  it("keeps the player's own flag controls after the alliance ends, so they can clear it", async () => {
    await unlock();
    const allied = ownTile({ x: 4, y: 3, ownerId: "ex-ally", muster: { ownerId: "me", amount: 10, mode: "HOLD", updatedAt: 0 } });
    expect(buildMusterActions(allied, state([ownTile({ x: 3, y: 3 }), allied], []))).toContainEqual(expect.objectContaining({ id: "muster_clear" }));
  });
});
