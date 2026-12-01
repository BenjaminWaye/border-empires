// Owner decision 2026-11-30: Diplomatic Dominance goes to the realm's top
// liege, the House in it sworn to nobody, not to its largest member.
import { describe, expect, it } from "vitest";

import { diplomaticDominanceLeader, realmTopLiege } from "./diplomatic-dominance-leader.js";
import type { VictoryMetrics } from "./season-victory-objectives.js";

const metric = (controlledTiles: number, diplomaticWeight = 1): VictoryMetrics =>
  ({ towns: 0, settledTiles: controlledTiles, controlledTiles, diplomaticWeight, dockTiles: 0, incomePerMinute: 0, name: "x" });

/** bonds: [sworn, liege] pairs (liege null: a bond the simulation has no liege for). */
const realm = (tiles: Record<string, number>, bonds: Array<[string, string | null]>, weights: Record<string, number> = {}) => {
  const allies = new Map<string, Set<string>>(Object.keys(tiles).map((id) => [id, new Set()]));
  const lieges = new Map<string, Set<string>>(Object.keys(tiles).map((id) => [id, new Set()]));
  for (const [a, b] of bonds) {
    const other = b ?? `${a}-peer`;
    allies.get(a)!.add(other);
    allies.get(other)!.add(a);
    if (b) lieges.get(a)!.add(b);
  }
  const metrics = new Map(Object.entries(tiles).map(([id, n]) => [id, metric(n, weights[id])]));
  return diplomaticDominanceLeader(metrics, allies, lieges, new Set(Object.keys(tiles)));
};

describe("diplomaticDominanceLeader", () => {
  it("a sworn House larger than its liege does not win; the liege does", () => {
    const result = realm({ liege: 10, sworn: 90 }, [["sworn", "liege"]]);
    expect(result.leaderPlayerId).toBe("liege");
    expect(result).toMatchObject({ blocControlledTiles: 100, leaderControlledTiles: 10, blocMemberCount: 2 });
  });

  it("the top of a chain of oaths wins", () => {
    expect(realm({ top: 5, mid: 50, low: 100 }, [["mid", "top"], ["low", "mid"]]).leaderPlayerId).toBe("top");
  });

  it("counts Chancery V's doubled land toward the realm total", () => {
    expect(realm({ liege: 10, sworn: 20 }, [["sworn", "liege"]], { sworn: 2 }).blocControlledTiles).toBe(50);
  });

  it("gives no winner to a realm with two Houses sworn to nobody in it", () => {
    // a swore to both b and c: b and c are each sworn to nobody, inside one connected realm.
    const twoLieges = realm({ a: 10, b: 20, c: 30 }, [["a", "b"], ["a", "c"]]);
    expect(twoLieges.leaderPlayerId).toBeUndefined();
  });

  it("gives no winner to a cycle of oaths", () => {
    expect(realm({ a: 10, b: 20, c: 30 }, [["a", "b"], ["b", "c"], ["c", "a"]]).leaderPlayerId).toBeUndefined();
  });

  it("gives no winner to a bond the simulation has no liege for", () => {
    expect(realmTopLiege(new Set(["a", "b"]), new Map())).toBeUndefined();
  });
});
