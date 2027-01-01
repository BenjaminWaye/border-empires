import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Six-player playtest 2027-01-01 (pt-predator): an army could only cross its own land by disbanding its flag, walking
// every regiment home and calling them to a new one.
vi.hoisted(() => { process.env.MUSTER_SYSTEM_ENABLED = "true"; });
beforeAll(() => vi.stubEnv("REGIMENTS_ENABLED", "true"));
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => void vi.spyOn(Math, "random").mockReturnValue(0.5));
afterEach(() => vi.restoreAllMocks());

const { FLAG, leaveHouse, onFlag } = await import("./regiment-away.test-support.js");
type World = ReturnType<typeof leaveHouse>;

let clientSeq = 0;
const order = async (w: World, payload: object): Promise<string[]> => {
  const refused: string[] = [];
  const stop = w.runtime.onEvent((event) => { if (event.eventType === "COMMAND_REJECTED") refused.push(event.code); });
  w.runtime.submitCommand({ commandId: `c${(clientSeq += 1)}`, sessionId: "s", playerId: "p1", clientSeq, issuedAt: w.now(), type: "SET_MUSTER", payloadJson: JSON.stringify(payload) });
  await Promise.resolve();
  if (typeof stop === "function") stop();
  return refused;
};
const moveTo = (x: number, y: number) => ({ x: FLAG.x, y: FLAG.y, mode: "MARCH", targetX: x, targetY: y });

describe("an army ordered to its own land", () => {
  it("walks there with its flag, every regiment as it was, and nothing is trained for it", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: [...onFlag(1), { ...onFlag(2)[1]!, size: 80, wins: 2 }] } });
    expect(await order(w, moveTo(57, 62))).toEqual([]);
    expect(w.flags()).toMatchObject([{ x: 57, y: 62, muster: { mode: "HOLD", keepRegiments: 2 } }]);
    expect(w.house().regiments).toMatchObject([{ id: "f0", status: "MARCHING" }, { id: "f1", status: "MARCHING" }]);
    w.pass(40);
    expect(w.flags()).toHaveLength(1);
    expect(w.flags()[0]!.muster.regiments).toMatchObject([{ id: "f0", size: 100 }, { id: "f1", wins: 2 }]);
    expect(w.house().regiments ?? []).toHaveLength(0);
  });

  it("joins the flag that stands there", async () => {
    const w = leaveHouse({ flag: { mode: "HOLD", regiments: onFlag(2) } });
    expect(await order(w, { x: 58, y: 58, mode: "HOLD" })).toEqual([]);
    expect(await order(w, moveTo(58, 58))).toEqual([]);
    w.pass(40);
    expect(w.flags()).toHaveLength(1);
    expect(w.flags()[0]).toMatchObject({ x: 58, y: 58, muster: { regiments: [{ id: "f0" }, { id: "f1" }] } });
  });

  it("stays while its attack is being fought", async () => {
    const w = leaveHouse({ flag: { regiments: onFlag(4) } });
    for (let i = 0; i < 60 && w.runtime.exportState().activeLocks.length === 0; i += 1) w.pass(1);
    expect(await order(w, moveTo(57, 62))).not.toEqual([]);
    expect(w.flags()[0]).toMatchObject(FLAG);
  });
});
