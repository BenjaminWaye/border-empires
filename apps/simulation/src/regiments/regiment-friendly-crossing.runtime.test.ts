import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";

// Six-player playtest 2027-01-02, pt-predator: a House swore fealty, its land lay across the way to the next town, and the
// army sent there for "65s" never left.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");

const march = (steps: number) => ({ mode: "MARCH" as const, targetX: FLAG.x + steps, targetY: FLAG.y, regiments: onFlag(3), commitManpower: 60 });
const OPEN = { ownerId: undefined, ownershipState: undefined } as unknown as Partial<DomainTileState>;
/** The friend holds five columns right across the way; open land lies behind them. */
const acrossTheWay = (x: number): Partial<DomainTileState> | undefined => (x > FLAG.x + 5 ? OPEN : undefined);

describe("a march through a friend's land", () => {
  it("walks through it at marching pace and takes the land behind it", () => {
    const w = leaveHouse({ allied: true, flag: march(7), rival: acrossTheWay });
    w.pass(5);
    const early = w.flags();
    expect(early).toHaveLength(1);
    expect(early[0]!.x).toBeGreaterThan(FLAG.x);
    expect(early[0]!.x).toBeLessThan(FLAG.x + 5);
    expect(early[0]!.muster.regiments).toHaveLength(3);
    w.pass(90);
    expect(w.tileAt(FLAG.x + 7, FLAG.y)?.ownerId).toBe("p1");
    expect(w.flags()).toMatchObject([{ x: FLAG.x + 7, y: FLAG.y, muster: { mode: "HOLD" } }]);
    expect(w.flags()[0]!.muster.regiments).toHaveLength(3);
    // The friend's land is still the friend's.
    for (let x = FLAG.x + 1; x <= FLAG.x + 5; x += 1) expect(w.tileAt(x, FLAG.y)?.ownerId).toBe("p2");
  });

  it("does not walk into a House that became a friend during the march", () => {
    const w = leaveHouse({ allied: true, flag: march(4) });
    w.pass(60);
    expect(w.flags()).toMatchObject([{ x: FLAG.x, y: FLAG.y }]);
  });
});
