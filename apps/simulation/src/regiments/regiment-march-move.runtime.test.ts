import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ARMY_OPEN_LAND_PACE, COMBAT_LOCK_MS, REGIMENT_REGROUP_MS, type RegimentState } from "@border-empires/shared";

// Owner 2026-12-31: "the regiments shouldnt start from the flag every time but instead spend some time regrouping on the
// tile they captured and then continue". Before: Jay's army took a town 25 tiles away while it stood at its flag, and the
// town was lost again within the day.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, HOME, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");

type World = ReturnType<typeof leaveHouse>;
const march = (steps: number, regiments = onFlag(4)) => ({ mode: "MARCH" as const, targetX: FLAG.x + steps, targetY: FLAG.y, regiments, commitManpower: 240 });
/** Lets time pass until `done`, a second at a time. */
const until = (w: World, done: () => boolean, seconds = 300): void => {
  for (let i = 0; i < seconds && !done(); i += 1) w.pass(1);
  expect(done()).toBe(true);
};
const only = (w: World) => {
  expect(w.flags()).toHaveLength(1);
  return w.flags()[0]!;
};

describe("a marching army stands on what it takes", () => {
  it("moves to the tile it won, regroups there for a minute, then goes on from there", () => {
    const w = leaveHouse({ flag: march(3) });
    until(w, () => w.attacks() === 1);
    const first = only(w);
    expect(first.x).toBe(FLAG.x + 1);
    expect(w.tileAt(first.x, first.y)?.ownerId).toBe("p1");
    expect(first.muster).toMatchObject({ mode: "MARCH", targetX: FLAG.x + 3, movedFrom: { x: FLAG.x, y: FLAG.y }, regroupUntil: w.now() + REGIMENT_REGROUP_MS });
    expect(first.muster.regiments?.length).toBeGreaterThan(0);
    expect(first.muster.amount).toBeCloseTo(first.muster.regiments!.reduce((sum, r) => sum + r.size, 0), 5);
    expect(w.muster()).toBeUndefined();
    // Nothing is attacked while it regroups; then the march goes on by itself.
    w.pass(59);
    expect(w.attacks()).toBe(1);
    until(w, () => w.attacks() === 2, 200);
    expect(only(w).x).toBe(FLAG.x + 2);
  });

  it("stays on the target it took and holds it", () => {
    const w = leaveHouse({ flag: march(1) });
    until(w, () => w.attacks() === 1);
    w.pass(5);
    const flag = only(w);
    expect(flag).toMatchObject({ x: FLAG.x + 1, y: FLAG.y });
    expect(flag.muster).toMatchObject({ mode: "HOLD", awaitingOrders: { x: FLAG.x + 1, y: FLAG.y } });
    expect(flag.muster.regiments?.length).toBeGreaterThan(0);
  });

  // Six-player playtest 2027-01-07: three of six closed the game with their army a few tiles short of its first battle.
  it("takes land nobody defends in half the time, and a garrisoned tile in the usual", () => {
    const taking = (rival: NonNullable<Parameters<typeof leaveHouse>[0]["rival"]>): number => {
      const w = leaveHouse({ flag: march(3), rival });
      until(w, () => w.runtime.exportState().activeLocks.length > 0);
      return w.runtime.exportState().activeLocks[0]!.resolvesAt - w.now();
    };
    const garrisoned = taking(() => undefined as never);
    const open = taking(() => ({ ownershipState: "FRONTIER" }));
    expect(garrisoned).toBeGreaterThanOrEqual(COMBAT_LOCK_MS);
    expect(garrisoned - open).toBe(COMBAT_LOCK_MS * (1 - ARMY_OPEN_LAND_PACE));
  });

  it("goes along over open land without a stop and stands at the end of the march", () => {
    const open = (x: number) => (x <= FLAG.x + 4 ? { ownerId: undefined as never, ownershipState: undefined as never } : undefined);
    const w = leaveHouse({ flag: march(3, onFlag(2)), rival: open });
    until(w, () => w.tileAt(FLAG.x + 1, FLAG.y)?.ownerId === "p1");
    // It stayed at FLAG and walked out again for every tile (six-player playtest 2027-01-01, pt-predator).
    expect(only(w)).toMatchObject({ x: FLAG.x + 1, muster: { mode: "MARCH", regiments: [{ id: "f0" }, { id: "f1" }] } });
    expect(only(w).muster.regroupUntil).toBeUndefined();
    const start = w.now();
    until(w, () => w.tileAt(FLAG.x + 3, FLAG.y)?.ownerId === "p1");
    expect(w.now() - start).toBeLessThan(30_000);
    w.pass(2);
    expect(only(w)).toMatchObject({ x: FLAG.x + 3, muster: { mode: "HOLD" } });
    expect(only(w).muster.regroupUntil).toBeUndefined();
  });

  // Round 20 (pt-predator): 338 of 338 lost at 87%. "Your morale broke", and nobody had run.
  it("routed, loses the tile it attacked from and walks home with a quarter of its strength", () => {
    // Each battle rolls the attacker's luck, then the defender's: the worst and the best.
    const rout = (count: number) => {
      let calls = 0;
      vi.spyOn(Math, "random").mockImplementation(() => (calls++ % 2 === 0 ? 0 : 0.999));
      const w = leaveHouse({ flag: { ...march(1, onFlag(count)), commitManpower: 90 }, manpower: 0, rival: (x, y) => (x === FLAG.x + 1 && y === FLAG.y ? { fort: { ownerId: "p2", status: "active", variant: "FORT" } } : undefined) });
      until(w, () => w.attacks() === 1);
      expect(w.tileAt(FLAG.x + 1, FLAG.y)?.ownerId).toBe("p2");
      return w;
    };
    const all = rout(3);
    expect(all.tileAt(FLAG.x, FLAG.y)?.ownerId).toBe("p2");
    expect(all.flags()).toEqual([]);
    expect(all.house().regiments).toMatchObject([0, 1, 2].map((i) => ({ id: `f${i}`, size: 25 })));
    // One that stayed out of the battle holds the tile.
    const held = rout(4);
    expect(only(held)).toMatchObject({ x: FLAG.x, y: FLAG.y });
    expect(only(held).muster.regiments?.map((r) => r.size)).toEqual([25, 25, 25, 100]);
  });

  it("sends its player the rounds of each battle as it starts", () => {
    const w = leaveHouse({ flag: march(1) });
    const courses: unknown[] = [];
    w.runtime.onEvent((event) => { if (event.eventType === "COMMAND_ACCEPTED" && event.playerId === "p1" && event.actionType === "ATTACK") courses.push(event.combatResult?.battleCourse); });
    until(w, () => w.attacks() === 1);
    const course = courses[0] as Array<[number, number]>;
    expect(course[0]![1]).toBe(50);
    expect(course.at(-1)![1]).toBe(0);
    expect(course.length).toBeGreaterThan(2);
  });

  // Six-player playtest 2027-01-01 (pt-warlord): Insurgents took one tile of the trail behind four regiments and all of
  // them were gone without a fight, right after their first win.
  it("keeps its ground and its regiments when the trail behind it is cut, and can march on", async () => {
    const raider = { x: FLAG.x + 1, y: FLAG.y + 1 };
    const w = leaveHouse({
      flag: march(3, onFlag(2)),
      rival: (x, y) => {
        if (x === raider.x && y === raider.y) return { muster: { ownerId: "p2", amount: 100, mode: "HOLD", setAt: 1_000, updatedAt: 1_000, regiments: onFlag(1).map((r) => ({ ...r, id: "raider", homeX: 70, homeY: 60 })) } };
        return x <= FLAG.x + 4 ? { ownerId: undefined as never, ownershipState: undefined as never } : undefined;
      }
    });
    until(w, () => only(w).x === FLAG.x + 3);
    w.runtime.submitCommand({ commandId: "cut", sessionId: "s", playerId: "p2", clientSeq: 1, issuedAt: w.now(), type: "ATTACK", payloadJson: JSON.stringify({ fromX: raider.x, fromY: raider.y, toX: FLAG.x + 1, toY: FLAG.y }) });
    await Promise.resolve();
    until(w, () => w.tileAt(FLAG.x + 1, FLAG.y)?.ownerId === "p2", 60);
    expect(only(w)).toMatchObject({ x: FLAG.x + 3, muster: { regiments: [{ id: "f0" }, { id: "f1" }] } });
    expect(w.tileAt(FLAG.x + 2, FLAG.y)?.ownerId).toBe("p1");
    w.runtime.submitCommand({ commandId: "on", sessionId: "s", playerId: "p1", clientSeq: 1, issuedAt: w.now(), type: "EXPAND", payloadJson: JSON.stringify({ fromX: FLAG.x + 3, fromY: FLAG.y, toX: FLAG.x + 4, toY: FLAG.y }) });
    await Promise.resolve();
    until(w, () => w.tileAt(FLAG.x + 4, FLAG.y)?.ownerId === "p1", 60);
  });

  // Six-player playtest 2026-12-31 (pt-warlord): two regiments won 20 of 21 fights over the open tiles in front of a camp
  // and never attacked it: the second front wore one below 70, it left to rest, and the ground was lost again.
  it("goes straight down its route and strikes a town from the first tile it holds beside it", () => {
    const town = { x: FLAG.x + 3, y: FLAG.y };
    const w = leaveHouse({
      flag: march(3),
      rival: (x, y) => (x === town.x && y === town.y ? { town: { type: "MARKET", populationTier: "TOWN" } } : { ownershipState: "FRONTIER" })
    });
    const strikes = () => w.runtime.exportState().activeLocks.some((lock) => lock.targetKey === `${town.x},${town.y}`);
    until(w, strikes);
    const beside = w.runtime.exportState().tiles.filter((t) => t.ownerId === "p1" && t.x > FLAG.x && Math.max(Math.abs(t.x - town.x), Math.abs(t.y - town.y)) === 1);
    expect(beside).toHaveLength(1);
    expect(w.attacks()).toBe(2); // nothing beside the route
    expect(only(w).muster.regiments?.every((r) => r.size >= 70)).toBe(true);
  });

  // Six-player playtest 2027-01-07 (pt-warlord): the last tile before a town wore one of three to 49.8. It left, and the
  // two others lost at 82% what the three would have fought at 94%.
  it("keeps a regiment worn to 40 with it for the town it was sent at", () => {
    const town = { x: FLAG.x + 1, y: FLAG.y };
    const w = leaveHouse({
      flag: { ...march(1, [...onFlag(2), { ...onFlag(3)[2]!, size: 40 }]), commitManpower: 90 },
      rival: (x, y) => (x === town.x && y === town.y ? { town: { type: "MARKET", populationTier: "TOWN" } } : undefined)
    });
    vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);
    until(w, () => w.runtime.exportState().activeLocks.some((lock) => lock.targetKey === `${town.x},${town.y}`), 200);
    expect(only(w).muster.regiments).toHaveLength(3);
  });

  // Six-player playtest 2027-01-01 (pt-oldphone): three regiments set out for a camp at 3:1. The land wore one below 70,
  // it walked home from the tile beside the camp, and the two left waited there for a third until both were destroyed.
  describe("on its way to an Insurgent camp", () => {
    const camp = { x: FLAG.x + 5, y: FLAG.y };
    const wilds = (x: number, y: number) =>
      x === camp.x && y === camp.y
        ? { ownerId: "barbarian-1", ownershipState: "SETTLED" as const, town: { type: "MARKET" as const, populationTier: "SETTLEMENT" as const } }
        : { ownerId: "barbarian-1", ownershipState: "FRONTIER" as const };
    const strikes = (w: World) => () => w.runtime.exportState().activeLocks.some((lock) => lock.targetKey === `${camp.x},${camp.y}`);

    it("keeps the worn regiment with it and attacks", () => {
      const w = leaveHouse({ flag: { ...march(5, onFlag(3)), commitManpower: 90 }, rival: wilds });
      vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);
      until(w, strikes(w), 200);
      expect(only(w).muster.regiments).toHaveLength(3);
      expect(only(w).muster.regiments!.some((r) => r.size < 70)).toBe(true);
    });

    it("attacks with what it has when the rest can't be had", () => {
      const w = leaveHouse({ flag: { ...march(5, onFlag(2)), commitManpower: 120 }, rival: wilds, manpower: 20 });
      until(w, strikes(w), 200);
      expect(only(w).muster.regiments).toHaveLength(2);
    });

    // The next round (pt-grandparent): "Win chance 75%", "trains 2 for 200 MP", and one regiment went in at 50%.
    it("waits for the regiments its order trains, and strikes with all of them", () => {
      const w = leaveHouse({ flag: { ...march(5, onFlag(1)), commitManpower: 90 }, rival: wilds });
      w.pass(4);
      expect(w.house().regiments?.filter((r) => r.status === "TRAINING")).toHaveLength(2);
      until(w, strikes(w), 400);
      expect(only(w).muster.regiments).toHaveLength(3);
    });
  });

  // Six-player playtest 2027-01-01 (pt-predator): eight marched at 4:1, one went home hurt, and the seven stood a tile from
  // the town on "Needs 4–8 regiments. 7 here" while the player thought it was falling.
  it("attacks a House's town without waiting for a hurt regiment to heal at home and come back", () => {
    const hurt: RegimentState = { id: "hurt", homeX: HOME.x, homeY: HOME.y, size: 40, status: "MARCHING", returning: true, targetX: HOME.x, targetY: HOME.y, departedAt: 1_000, arrivesAt: 400_000, forFlagX: FLAG.x, forFlagY: FLAG.y };
    const w = leaveHouse({ flag: { ...march(1, onFlag(3)), commitManpower: 480 }, regiments: [hurt] });
    until(w, () => w.attacks() === 1, 60);
    expect(only(w).muster.regiments).toHaveLength(3);
  });

  // Six-player playtest 2027-01-01 (pt-predator): three whole regiments, no manpower, "Send anyway", and nothing happened.
  it("goes at a House's guarded land with all it has when it outnumbers the defenders and no more can be had", () => {
    const guard = onFlag(1).map((r) => ({ ...r, id: "guard", homeX: 70, homeY: 60 }));
    const rival = (x: number, y: number) => (x === FLAG.x + 1 && y === FLAG.y ? { muster: { ownerId: "p2", amount: 100, mode: "HOLD" as const, setAt: 1_000, updatedAt: 1_000, regiments: guard } } : undefined);
    const w = leaveHouse({ flag: { ...march(1, onFlag(3)), commitManpower: 90 }, rival, manpower: 0 });
    until(w, () => w.attacks() === 1, 30);
    const even = leaveHouse({ flag: { ...march(1, onFlag(2)), commitManpower: 90 }, rival, manpower: 0 });
    even.pass(60);
    expect(even.attacks()).toBe(0);
    expect(only(even).muster.regimentWait).toMatchObject({ x: FLAG.x + 1, y: FLAG.y });
  });

  // Six-player playtest 2027-01-05 (pt-warlord): six of the seven ordered at 4:1 stood a tile short of the town, where one
  // regiment guarded the land in the way, and the rule above only knew the town itself.
  it("goes at guarded land in its way with what it has, at 2:1 or better, when no more can be had", () => {
    // One regiment guards every tile within 3 of its flag, so there is no softer way round.
    const guard = onFlag(1).map((r) => ({ ...r, id: "guard", homeX: 70, homeY: 60 }));
    const rival = (x: number, y: number) => (x === FLAG.x + 1 && y === FLAG.y ? { muster: { ownerId: "p2", amount: 100, mode: "HOLD" as const, setAt: 1_000, updatedAt: 1_000, regiments: guard } } : undefined);
    const w = leaveHouse({ flag: { ...march(3, onFlag(5)), commitManpower: 480 }, rival, manpower: 0 });
    until(w, () => w.attacks() === 1, 30);
    const few = leaveHouse({ flag: { ...march(3, onFlag(3)), commitManpower: 480 }, rival, manpower: 0 });
    few.pass(60);
    expect(few.attacks()).toBe(0);
    expect(only(few).muster.regimentWait).toMatchObject({ x: FLAG.x + 1 });
  });

  // Six-player playtest round 22 (pt-warlord): seven of seven asked for an eighth two tiles from a base. The pool could pay
  // for one and no home had room.
  it("goes on within seconds once it knows that no more can be had", () => {
    const guard = onFlag(1).map((r) => ({ ...r, id: "guard", homeX: 70, homeY: 60 }));
    const rival = (x: number, y: number) => (x === FLAG.x + 1 && y === FLAG.y ? { muster: { ownerId: "p2", amount: 100, mode: "HOLD" as const, setAt: 1_000, updatedAt: 1_000, regiments: guard } } : undefined);
    const w = leaveHouse({ flag: { ...march(3, onFlag(7)), commitManpower: 120 }, rival, manpower: 1_000 });
    // The server's own tick: every second while its player looks on.
    const seconds = Array.from({ length: 6 }, () => {
      w.pass(1);
      w.runtime.tickMuster(w.now());
      return w.muster()?.inFlight === true;
    });
    expect(seconds).toEqual([false, false, false, true, true, true]);
  });

  it("is followed by the regiments on their way, training or refilling for it", () => {
    const bound: RegimentState[] = [
      { id: "walking", homeX: HOME.x, homeY: HOME.y, size: 100, status: "MARCHING", targetX: FLAG.x, targetY: FLAG.y, departedAt: 1_000, arrivesAt: 500_000 },
      { id: "training", homeX: HOME.x, homeY: HOME.y, size: 100, status: "TRAINING", readyAt: 600_000, forFlagX: FLAG.x, forFlagY: FLAG.y }
    ];
    const w = leaveHouse({ flag: march(3), regiments: bound });
    until(w, () => w.attacks() === 1);
    const at = only(w);
    const of = (id: string) => w.house().regiments?.find((r) => r.id === id);
    expect(of("walking")).toMatchObject({ targetX: at.x, targetY: at.y, arrivesAt: 502_000 });
    expect(of("training")).toMatchObject({ forFlagX: at.x, forFlagY: at.y });
    w.pass(620);
    expect(w.flags().flatMap((f) => f.muster.regiments ?? []).map((r) => r.id)).toContain("walking");
  });

  it("leaves a flag told to clear nearby on its post", () => {
    const w = leaveHouse({ flag: { regiments: onFlag(4) } });
    until(w, () => w.attacks() >= 2);
    expect(only(w)).toMatchObject({ x: FLAG.x, y: FLAG.y });
  });

  it("out of reach, a lone worn regiment waits for relief instead of leaving the ground it took", () => {
    const w = leaveHouse({ flag: { ...march(3, onFlag(1, 25)), movedFrom: { x: 60, y: 60, at: 1_000 } } });
    vi.spyOn(w.runtime, "isPlayerTileInReach").mockReturnValue(false);
    for (let i = 0; i < 90; i += 1) {
      w.pass(1);
      expect(only(w).muster.regiments?.length).toBeGreaterThan(0);
    }
    // The relief came; the worn one went home.
    expect(only(w).muster.regiments?.map((r) => r.id)).not.toContain("f0");
  });
});
