import { afterEach, describe, expect, it } from "vitest";
import type { DomainTileState } from "@border-empires/game-domain";
import type { SimulationEvent } from "@border-empires/sim-protocol";
import { REGIMENT_MARCH_MS_PER_TILE, REGIMENT_SIZE, REGIMENT_TRAIN_MS } from "@border-empires/shared";
import { SimulationRuntime } from "../runtime/runtime.js";

// End to end through the real runtime and its command dispatch: train at a City, wait out the
// training on the 1s side tick, send to a flag, and the flag gains the regiment's manpower.
const humanPlayer = (id: string) => ({
  id,
  isAi: false,
  points: 1_000,
  manpower: 1_000,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

const world = (): DomainTileState[] => [
  { x: 10, y: 10, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", town: { type: "MARKET", populationTier: "CITY" } },
  { x: 13, y: 10, terrain: "LAND", ownerId: "p1", ownershipState: "SETTLED", muster: { ownerId: "p1", amount: 20, mode: "HOLD", setAt: 1_000, updatedAt: 1_000 } }
];

const previousFlag = process.env["REGIMENTS_ENABLED"];
afterEach(() => {
  if (previousFlag === undefined) delete process.env["REGIMENTS_ENABLED"];
  else process.env["REGIMENTS_ENABLED"] = previousFlag;
});

const build = (enabled: boolean) => {
  process.env["REGIMENTS_ENABLED"] = enabled ? "true" : "false";
  let now = 1_000;
  const seen: SimulationEvent[] = [];
  const runtime = new SimulationRuntime({ now: () => now, initialPlayers: new Map([["p1", humanPlayer("p1")]]), seedTiles: new Map(), initialState: { tiles: world(), activeLocks: [] } });
  runtime.onEvent((event) => seen.push(event));
  let seq = 0;
  const submit = async (type: string, payload: Record<string, unknown>) => {
    seq += 1;
    runtime.submitCommand({ commandId: `c${seq}`, sessionId: "s1", playerId: "p1", clientSeq: seq, issuedAt: now, type, payloadJson: JSON.stringify(payload) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    return seen.find((event) => "commandId" in event && event.commandId === `c${seq}` && (event.eventType === "COMMAND_RESOLVED" || event.eventType === "COMMAND_REJECTED"));
  };
  const regiments = () => runtime.exportState().players.find((player) => player.id === "p1")?.regiments;
  // Exported tiles carry the flag serialized as musterJson.
  const flagAmount = () => {
    const json = runtime.exportState().tiles.find((tile) => tile.x === 13 && tile.y === 10)?.musterJson;
    return json ? (JSON.parse(json) as { amount: number }).amount : undefined;
  };
  return { runtime, seen, submit, regiments, flagAmount, advance: (ms: number) => (now += ms) };
};

describe("regiments through the runtime", () => {
  it("trains, waits, marches and joins a flag", async () => {
    const t = build(true);
    expect(await t.submit("TRAIN_REGIMENT", { x: 10, y: 10 })).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    expect(t.regiments()).toEqual([expect.objectContaining({ status: "TRAINING", homeX: 10, homeY: 10, size: REGIMENT_SIZE })]);
    expect(t.seen.some((event) => event.eventType === "PLAYER_MESSAGE" && event.messageType === "REGIMENTS")).toBe(true);

    t.runtime.tickSideTickers(t.advance(REGIMENT_TRAIN_MS));
    const id = t.regiments()![0]!.id;
    expect(t.regiments()![0]!.status).toBe("STATIONED");

    expect(await t.submit("SEND_REGIMENT", { regimentId: id, x: 13, y: 10 })).toMatchObject({ eventType: "COMMAND_RESOLVED" });
    t.runtime.tickSideTickers(t.advance(3 * REGIMENT_MARCH_MS_PER_TILE));
    expect(t.flagAmount()).toBe(20 + REGIMENT_SIZE);
    expect(t.regiments()).toBeUndefined();
  });

  it("refuses both commands with the switch off", async () => {
    const t = build(false);
    expect(await t.submit("TRAIN_REGIMENT", { x: 10, y: 10 })).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENTS_DISABLED" });
    expect(await t.submit("SEND_REGIMENT", { regimentId: "x", x: 13, y: 10 })).toMatchObject({ eventType: "COMMAND_REJECTED", code: "REGIMENTS_DISABLED" });
    expect(t.regiments()).toBeUndefined();
  });
});
