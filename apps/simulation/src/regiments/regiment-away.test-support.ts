// A House whose player sets its flags and leaves: the runtime on a fake clock, driven only by its own timers and the
// server's ticks (no commands), for as long as the test says.
import type { DomainTileState } from "@border-empires/game-domain";
import { DEFAULT_AUTO_SETTLE_PREFS, type FlagRegiment, type MusterState, type RegimentState } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";

export const FLAG = { x: 63, y: 60 };
export const HOME = { x: 60, y: 60 };

export const onFlag = (count: number, size = 100): FlagRegiment[] => Array.from({ length: count }, (_, i) => ({ id: `f${i}`, homeX: HOME.x, homeY: HOME.y, size }));

export type AwayWorld = {
  flag?: Partial<MusterState> | undefined;
  /** The rival's land, x from 64: how each tile is held. */
  rival?: (x: number, y: number) => Partial<DomainTileState> | undefined;
  regiments?: RegimentState[];
  rivalRegiments?: RegimentState[];
  manpower?: number;
  coin?: number;
  /** The neighbour (p2) is a friend. */
  allied?: boolean;
};

export const leaveHouse = (options: AwayWorld) => {
  let now = 1_000;
  const timers: { at: number; run: () => void }[] = [];
  const player = (id: string, regiments: RegimentState[] | undefined) => ({
    id, isAi: false, points: id === "p1" ? options.coin ?? 100_000 : 100_000, manpower: id === "p1" ? options.manpower ?? 1_000 : 1_000, manpowerUpdatedAt: now, techIds: new Set<string>(), domainIds: new Set<string>(),
    mods: { attack: 1, defense: 1, income: 1, vision: 1 }, techRootId: "rewrite-local", allies: new Set<string>(options.allied ? [id === "p1" ? "p2" : "p1"] : []), autoSettle: { ...DEFAULT_AUTO_SETTLE_PREFS }, ...(regiments?.length ? { regiments } : {})
  });
  const tiles: DomainTileState[] = [];
  for (let y = 54; y <= 66; y += 1) {
    for (let x = 56; x <= 76; x += 1) {
      const mine = x <= FLAG.x;
      const own = mine ? { ownerId: "p1", ownershipState: "SETTLED" as const } : { ownerId: "p2", ownershipState: "SETTLED" as const, ...options.rival?.(x, y) };
      const tile: DomainTileState = { x, y, terrain: "LAND", ...own };
      if (x === HOME.x && y === HOME.y) tile.town = { type: "MARKET", populationTier: "METROPOLIS" };
      if (x === FLAG.x && y === FLAG.y && options.flag) tile.muster = { ownerId: "p1", amount: (options.flag.regiments ?? []).reduce((sum, r) => sum + r.size, 0), mode: "ADVANCE", setAt: now, updatedAt: now, ...options.flag };
      tiles.push(tile);
    }
  }
  const runtime = new SimulationRuntime({
    now: () => now,
    scheduleAfter: (delay: number, run: () => void) => { timers.push({ at: now + delay, run }); },
    initialPlayers: new Map([["p1", player("p1", options.regiments)], ["p2", player("p2", options.rivalRegiments)]]) as never,
    seedTiles: new Map(),
    initialState: { tiles, activeLocks: [] }
  });
  let attacks = 0;
  runtime.onEvent((event) => { if (event.eventType === "COMBAT_RESOLVED" && event.playerId === "p1") attacks += 1; });
  let second = 0;
  /** Lets `seconds` go by with no one at the keyboard. */
  const pass = (seconds: number): void => {
    for (let i = 0; i < seconds; i += 1) {
      now += 1_000;
      second += 1;
      for (let due = timers.filter((t) => t.at <= now); due.length; due = timers.filter((t) => t.at <= now)) {
        for (const timer of due) { timers.splice(timers.indexOf(timer), 1); timer.run(); }
      }
      runtime.tickSideTickers(now);
      runtime.tickWatchedMusterTiles(now);
      if (second % 30 === 0) runtime.tickMuster(now);
    }
  };
  const tileAt = (x: number, y: number) => runtime.exportState().tiles.find((tile) => tile.x === x && tile.y === y);
  const muster = (): MusterState | undefined => {
    const json = tileAt(FLAG.x, FLAG.y)?.musterJson;
    return json ? (JSON.parse(json) as MusterState) : undefined;
  };
  /** Where the player's flags stand now. */
  const flags = () => runtime.exportState().tiles.flatMap((tile) => {
    const state = tile.musterJson ? (JSON.parse(tile.musterJson) as MusterState) : undefined;
    return state?.ownerId === "p1" ? [{ x: tile.x, y: tile.y, muster: state }] : [];
  });
  const house = (id = "p1") => runtime.exportState().players.find((entry) => entry.id === id)!;
  const taken = (): number => runtime.exportState().tiles.filter((tile) => tile.ownerId === "p1" && tile.x > FLAG.x).length;
  return { runtime, pass, muster, flags, house, taken, tileAt, attacks: () => attacks, now: () => now };
};
