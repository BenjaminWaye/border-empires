import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { RegimentState } from "@border-empires/shared";

// Owner 2026-12-28: "This is a game where you set and leave so make sure that works with regiments". Measured before:
// a flag left alone used up its regiments within 10 minutes, then stood idle for hours beside a full pool.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
// Average luck in every battle.
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, HOME, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");

const waiting = (id: string, size = 100): RegimentState => ({ id, homeX: HOME.x, homeY: HOME.y, size, status: "STATIONED" });
const sizes = (w: ReturnType<typeof leaveHouse>): number[] => (w.muster()?.regiments ?? []).map((r) => r.size);

describe("a flag left alone", () => {
  it("keeps attacking on its orders until the pool is spent, not until its first regiments are", () => {
    const w = leaveHouse({ flag: { regiments: onFlag(3) } });
    w.pass(20 * 60);
    // Three regiments alone took 2 or 3 tiles.
    expect(w.taken()).toBeGreaterThan(6);
    expect(w.house().manpower).toBeLessThan(200);
    expect(w.muster()?.mode).toBe("ADVANCE");
  });

  it("trains the regiments its next target takes when it was given too few", () => {
    const w = leaveHouse({ flag: { regiments: onFlag(1) } });
    w.pass(30);
    expect(w.attacks()).toBe(0);
    w.pass(150);
    expect(w.attacks()).toBeGreaterThan(0);
  });

  it("asks for no more than the spending limit on its orders", () => {
    const w = leaveHouse({ flag: { regiments: onFlag(1), spendCap: 150 } });
    w.pass(300);
    expect(w.house().manpower).toBe(1_000);
    expect(w.house().regiments).toBeUndefined();
  });

  it("replaces a lost regiment from the pool", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(1), keepRegiments: 2 } });
    w.pass(2);
    expect(w.house().regiments).toEqual([expect.objectContaining({ status: "TRAINING", forFlagX: FLAG.x, forFlagY: FLAG.y })]);
    expect(w.house().manpower).toBe(900);
    w.pass(80);
    expect(sizes(w)).toEqual([100, 100]);
    // At the number it keeps, it takes nothing more.
    w.pass(300);
    expect(w.house().manpower).toBe(900);
  });

  it("outside reach sends a worn regiment home to refill, and gets it back whole", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), { id: "worn", homeX: HOME.x, homeY: HOME.y, size: 20 }] } });
    vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);
    w.pass(3);
    expect(sizes(w)).toEqual([100]);
    w.pass(120);
    expect(w.muster()?.regiments).toEqual([expect.objectContaining({ id: "f0", size: 100 }), expect.objectContaining({ id: "worn", size: 100 })]);
    expect(w.house().manpower).toBeCloseTo(920, 5);
  });

  it("holds a worn regiment back from battle while the pool can't refill it", () => {
    const w = leaveHouse({ manpower: 0, flag: { regiments: onFlag(2, 60) } });
    w.pass(120);
    expect(w.attacks()).toBe(0);
    expect(sizes(w)).toEqual([60, 60]);
    expect(w.house().manpower).toBeGreaterThanOrEqual(0);
  });

  it("calls a waiting regiment only when no home has room, and leaves one at home", () => {
    // A Metropolis holds 4: two on the flag, two waiting.
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(2), keepRegiments: 4 }, regiments: [waiting("a"), waiting("b")] });
    w.pass(120);
    expect(sizes(w)).toEqual([100, 100, 100]);
    expect(w.house().regiments).toEqual([expect.objectContaining({ status: "STATIONED" })]);
    expect(w.house().manpower).toBe(1_000);
  });

  it("skips a target its homes can't raise enough regiments for, and takes one it can", () => {
    // A fort of 3 regiments straight ahead takes 8 at Normal; this House's only home holds 4.
    const fort = { ownerId: "p2", status: "active" as const, variant: "FORT" as const };
    const guards = [0, 1, 2].map((i): RegimentState => ({ id: `g${i}`, homeX: 64, homeY: 60, size: 100, status: "STATIONED" }));
    const w = leaveHouse({ flag: { regiments: onFlag(2) }, rivalRegiments: guards, rival: (x, y) => (x === 64 && y === 60 ? { fort } : undefined) });
    w.pass(360);
    expect(w.muster()).toMatchObject({ supplyFull: true });
    expect(w.attacks()).toBeGreaterThan(0);
    expect(w.tileAt(64, 60)?.ownerId).toBe("p2");
  });

  // Regression (six-player playtest 2026-12-29): a march from a flag with no regiments was accepted and nobody ever came.
  it("a march from an empty flag calls every regiment its target takes, waiting ones first, and attacks with them all", () => {
    const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 1, targetY: FLAG.y, regiments: [] }, regiments: [waiting("a")] });
    w.pass(5);
    // Garrisoned land takes 2 at Normal: the waiting one marches, one more trains.
    expect(w.house().regiments).toEqual([expect.objectContaining({ id: "a", status: "MARCHING", targetX: FLAG.x }), expect.objectContaining({ status: "TRAINING", forFlagX: FLAG.x })]);
    expect(w.house().manpower).toBe(900);
    w.pass(30);
    expect(sizes(w)).toEqual([100]);
    expect(w.attacks()).toBe(0);
    w.pass(90);
    expect(w.attacks()).toBeGreaterThan(0);
  });

  // Round 20 (pt-oldphone): "calls 1 regiment, 2 in training" meant the two just paid for; two more trained for 200.
  it("a march takes the ones already in training before it trains any", () => {
    const trainee = (id: string, more: Partial<RegimentState> = {}): RegimentState => ({ ...waiting(id), status: "TRAINING", readyAt: Date.now() + 600_000, ...more });
    const open = (x: number) => (x < FLAG.x + 8 ? { ownerId: undefined as never, ownershipState: undefined as never } : undefined);
    for (const rival of [undefined, open]) {
      const end = rival ? 8 : 1;
      const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + end, targetY: FLAG.y, regiments: [] }, regiments: [waiting("a"), trainee("b")], ...(rival ? { rival } : {}) });
      w.pass(3);
      expect(w.house().regiments?.map((r) => r.id)).toEqual(["a", "b"]);
      expect(w.house().regiments?.[1]).toMatchObject({ status: "TRAINING", forFlagX: FLAG.x });
    }
  });

  // Six-player playtest 2026-12-30 (Jay): the sheet said "calls 1 regiment"; the flag kept one while two waited at home.
  it("a march calls the ready regiments its target takes while it is still on the way, and trains the rest then only with manpower over for the land", () => {
    const open = (x: number) => (x < FLAG.x + 8 ? { ownerId: undefined as never, ownershipState: undefined as never } : undefined);
    const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 8, targetY: FLAG.y, regiments: onFlag(1), commitManpower: 240 }, regiments: [waiting("a"), waiting("b")], rival: open, manpower: 150 });
    w.pass(3);
    expect(w.attacks()).toBe(0);
    expect(w.house().regiments?.filter((r) => r.targetX === FLAG.x || r.forFlagX === FLAG.x).map((r) => r.id)).toEqual(["a", "b"]);
    expect(w.house().regiments?.some((r) => r.status === "TRAINING")).toBe(false);
    const rich = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 8, targetY: FLAG.y, regiments: onFlag(1), commitManpower: 240 }, regiments: [waiting("a"), waiting("b")], rival: open });
    rich.pass(5);
    expect(rich.house().regiments?.filter((r) => r.status === "TRAINING" && r.forFlagX === rich.flags()[0]!.x)).toHaveLength(1);
  });

  // Six-player playtest 2027-01-01 (pt-warlord): Normal and Double both called 1, and one regiment fought the war alone.
  it("a march on a rival's open land calls as many of the ready regiments as its effort says, and trains none", () => {
    const open = (x: number) => (x < FLAG.x + 8 ? { ownerId: undefined as never, ownershipState: undefined as never } : { ownershipState: "FRONTIER" as const });
    const calledAt = (commitManpower: number): number => {
      const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 8, targetY: FLAG.y, regiments: onFlag(1), commitManpower }, regiments: [waiting("a"), waiting("b"), waiting("c"), waiting("d")], rival: open });
      w.pass(3);
      expect(w.house().regiments?.some((r) => r.status === "TRAINING")).toBe(false);
      return w.house().regiments?.filter((r) => r.forFlagX !== undefined || r.status === "MARCHING").length ?? 0;
    };
    // The frontier's own cost is 15, which Normal (2:1) sends: Light, Normal, Extra, Double.
    expect([7.5, 15, 22.5, 30].map(calledAt)).toEqual([0, 1, 2, 3]);
  });

  // Six-player playtest round 18 (pt-warlord): "March that way" and Go, and three ready regiments stayed at home.
  it("a march that ends on nobody's land takes the ready regiments along, and trains none", () => {
    const empty = () => ({ ownerId: undefined as never, ownershipState: undefined as never });
    const gone = (commitManpower: number | undefined, ids: string[]): string[] => {
      const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 6, targetY: FLAG.y, ...(commitManpower === undefined ? {} : { commitManpower }) }, regiments: ids.map((id) => waiting(id)), rival: empty });
      w.pass(3);
      expect(w.house().regiments?.some((r) => r.status === "TRAINING") ?? false).toBe(false);
      return w.house().regiments?.filter((r) => r.targetX === FLAG.x || r.forFlagX === FLAG.x).map((r) => r.id) ?? [];
    };
    expect(gone(undefined, ["a", "b", "c"])).toEqual(["a", "b"]);
    expect(gone(undefined, [])).toEqual([]);
  });

  // Round 19 (pt-grandparent): the card said "Calls 2 regiments"; the march looked at its end before the supply did, said
  // it waits for one there, and none of the three ready ones was called.
  it("takes them along too when the empty flag already waits at nobody's land", () => {
    const empty = () => ({ ownerId: undefined as never, ownershipState: undefined as never });
    const end = { x: FLAG.x + 6, y: FLAG.y };
    const w = leaveHouse({ flag: { mode: "MARCH", targetX: end.x, targetY: end.y, regiments: [], insufficientManpower: true, regimentWait: { ...end, regiments: 1 } }, regiments: [waiting("a"), waiting("b"), waiting("c")], rival: empty });
    w.pass(3);
    expect(w.house().regiments?.filter((r) => r.targetX === FLAG.x || r.forFlagX === FLAG.x).map((r) => r.id)).toEqual(["a", "b"]);
  });

  // Six-player playtest 2027-01-02 (pt-warlord): the card said "calls 4, trains 4"; four came, the flag stood a tile from
  // the town on "Needs 4-8 regiments, 4 here", and the rest were trained one after another.
  it("a march brings the number its card counted, whether or not its House still sees the land", () => {
    // One regiment and the garrison defend: 4 at Normal, with 2 the low end.
    const guards: RegimentState[] = [{ id: "g0", homeX: FLAG.x + 1, homeY: FLAG.y, size: 100, status: "STATIONED" }];
    const march = { mode: "MARCH" as const, targetX: FLAG.x + 1, targetY: FLAG.y, regiments: onFlag(1) };
    const town = { type: "MARKET" as const, populationTier: "TOWN" as const };
    const rival = (x: number, y: number) => (x === FLAG.x + 1 && y === FLAG.y ? { town } : undefined);
    const bound = (w: ReturnType<typeof leaveHouse>) => (w.house().regiments ?? []).filter((r) => r.forFlagX === FLAG.x).length;
    const seen = leaveHouse({ flag: march, rivalRegiments: guards, rival });
    seen.pass(8);
    expect(bound(seen)).toBe(3);
    const fogged = leaveHouse({ flag: march, rivalRegiments: guards, rival });
    vi.spyOn((fogged.runtime as unknown as { state: { visibilityCoverage: { isVisible: () => boolean } } }).state.visibilityCoverage, "isVisible").mockReturnValue(false);
    fogged.pass(8);
    expect(bound(fogged)).toBe(3);
  });

  // Six-player playtest 2026-12-29: "Calls 2", then a third regiment trained for 100 manpower nobody had agreed to. The
  // two arrived while the flag still showed the wait from before, and nobody else was on the way.
  it("a march that got the regiments it asked for trains no extra one", () => {
    const w = leaveHouse({ flag: { mode: "MARCH", targetX: FLAG.x + 1, targetY: FLAG.y, regiments: [] }, regiments: [waiting("a"), waiting("b")] });
    for (let i = 0; i < 200 && w.attacks() === 0; i += 1) {
      w.pass(1);
      // The army moves onto the tile it wins, so count it wherever its flag stands.
      const onFlags = w.flags().reduce((sum, flag) => sum + (flag.muster.regiments?.length ?? 0), 0);
      expect((w.house().regiments?.length ?? 0) + onFlags).toBe(2);
    }
    expect(w.attacks()).toBeGreaterThan(0);
  });

  it("an empty flag told to clear nearby still asks for nothing: only a march names what it is for", () => {
    const w = leaveHouse({ flag: { mode: "ADVANCE", regiments: [] } });
    w.pass(120);
    expect(w.house().manpower).toBe(1_000);
  });

  it("asks for nothing once its orders are done", () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(1), keepRegiments: 3, awaitingOrders: { at: 1_000 } } });
    w.pass(120);
    expect(w.house().manpower).toBe(1_000);
  });

  it("asks for nothing while the House can't pay its regiments", () => {
    const w = leaveHouse({ coin: 0, flag: { mode: "HOLD", regiments: onFlag(1), keepRegiments: 3 } });
    vi.spyOn((w.runtime as unknown as { regiments: { coin: { unpaid: () => boolean } } }).regiments.coin, "unpaid").mockReturnValue(true);
    w.pass(60);
    expect(w.house().manpower).toBe(1_000);
  });
});
