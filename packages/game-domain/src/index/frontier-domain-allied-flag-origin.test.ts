import { describe, expect, it } from "vitest";
import { validateFrontierCommand } from "./index.js";

// Owner decision 2026-12-08: the actor's own flag on an ally's land launches attacks and claims.
const input = (originIsAlliedMusterFlag: boolean) => ({
  now: 1_000,
  actor: { id: "p1", isAi: false, points: 1_000, manpower: 1_000, techIds: new Set<string>(), allies: new Set<string>(["p2"]) },
  actionType: "ATTACK" as const,
  from: { x: 10, y: 10, terrain: "LAND" as const, ownerId: "p2", ownershipState: "SETTLED" as const },
  to: { x: 11, y: 10, terrain: "LAND" as const, ownerId: "p3", ownershipState: "SETTLED" as const },
  actionGoldCost: 10,
  isAdjacent: true,
  isDockCrossing: false,
  isBridgeCrossing: false,
  crossingBlockedByAetherWall: false,
  defenderIsAlliedOrTruced: false,
  originMuster: 500,
  originIsAlliedMusterFlag
});

describe("frontier validation from a flag on allied ground", () => {
  it("accepts the ally's tile as origin when it carries the actor's flag", () => {
    expect(validateFrontierCommand(input(true)).ok).toBe(true);
  });

  it("still rejects an ally's tile without it", () => {
    expect(validateFrontierCommand(input(false))).toMatchObject({ ok: false, code: "NOT_OWNER" });
  });

  it("never crosses a sea lane or bridge from the ally's tile", () => {
    expect(validateFrontierCommand({ ...input(true), isAdjacent: false, isDockCrossing: true })).toMatchObject({ ok: false, code: "NOT_OWNER" });
    expect(validateFrontierCommand({ ...input(true), isAdjacent: false, isBridgeCrossing: true })).toMatchObject({ ok: false, code: "NOT_OWNER" });
  });

  it("still requires adjacency", () => {
    expect(validateFrontierCommand({ ...input(true), isAdjacent: false })).toMatchObject({ ok: false, code: "NOT_ADJACENT" });
  });
});
