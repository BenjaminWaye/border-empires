import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGIMENT_FLANK_MULT } from "@border-empires/shared";
import type { DomainTileState } from "@border-empires/game-domain";
import { consumeOriginMuster } from "../runtime-combat-resolution.js";
import { regimentFlagFacts, regimentTacticsModifiers } from "./regiment-tactics-runtime.js";

const flag = (x: number, y: number, regiments: Array<{ size: number; wins?: number }>): DomainTileState =>
  ({ x, y, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", muster: { ownerId: "p1", amount: regiments.reduce((s, r) => s + r.size, 0), mode: "HOLD", updatedAt: 0, regiments: regiments.map((r, i) => ({ id: `${x}-${i}`, homeX: 1, homeY: 1, ...r })) } }) as DomainTileState;

const attack = (flags: DomainTileState[], battle = true) => {
  const tiles = new Map(flags.map((tile) => [`${tile.x},${tile.y}`, tile]));
  return regimentTacticsModifiers({ tiles, flagKeys: tiles.keys(), attackerId: "p1", launch: { x: 9, y: 10 }, target: { x: 10, y: 10 }, payingFlag: flags[0], committed: 100, battle });
};

describe("flanks and ranks in the sim", () => {
  beforeEach(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
  afterEach(() => vi.unstubAllEnvs());

  it("a flag on another side flanks; one beside the attacker, an empty one or a switched-off world does not", () => {
    expect(attack([flag(9, 10, [{ size: 100 }]), flag(12, 10, [{ size: 100 }])])).toEqual({ flankAttackMult: REGIMENT_FLANK_MULT });
    expect(attack([flag(9, 10, [{ size: 100 }]), flag(9, 11, [{ size: 100 }])])).toEqual({});
    expect(attack([flag(9, 10, [{ size: 100 }]), flag(12, 10, [])])).toEqual({});
    vi.stubEnv("REGIMENTS_ENABLED", "false");
    expect(attack([flag(9, 10, [{ size: 100 }]), flag(12, 10, [{ size: 100 }])])).toEqual({});
  });

  it("veterans count in a battle, not in a camp's roll", () => {
    expect(attack([flag(9, 10, [{ size: 100, wins: 3 }])])).toEqual({ regimentRanksAttackMult: 1.1 });
    expect(attack([flag(9, 10, [{ size: 100, wins: 3 }])], false)).toEqual({});
  });

  it("leaves another House's flag out of the facts", () => {
    const theirs = flag(9, 10, [{ size: 100 }]);
    expect(regimentFlagFacts(new Map([["9,10", { ...theirs, muster: { ...theirs.muster!, ownerId: "p2" } }]]), ["9,10"], "p1")).toEqual([]);
  });

  it("only the regiments an attack sent count its win, and none for a defeat", () => {
    const run = (won: boolean) => {
      const tiles = new Map([["9,10", flag(9, 10, [{ size: 100 }, { size: 60 }])]]);
      consumeOriginMuster({ tiles, now: () => 0, replaceTileState: (key: string, tile: DomainTileState) => tiles.set(key, tile), emitEvent: () => {}, tileDeltaFromState: () => ({ x: 9, y: 10 }) } as never, "9,10", "p1", 20, 100, won);
      return tiles.get("9,10")!.muster!.regiments!.map((r) => [r.size, r.wins ?? 0]);
    };
    expect(run(true)).toEqual([[80, 1], [60, 0]]);
    expect(run(false)).toEqual([[80, 0], [60, 0]]);
  });
});
