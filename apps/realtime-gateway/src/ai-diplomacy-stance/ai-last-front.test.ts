import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";
import { describe, expect, it } from "vitest";

import { evaluateAiDiplomacy, type AiDiplomacyContext } from "./ai-diplomacy-evaluation.js";
import { memory, NOW, HOUR } from "./ai-diplomacy-pricing-test-helpers.js";
import type { AiDiplomacySnapshot } from "./ai-diplomacy-stance-input.js";
import { atPeaceLookup, openFronts } from "./ai-last-front.js";

type Tile = PlayerSubscriptionSnapshot["tiles"][number];
const tile = (x: number, y: number, extra: Partial<Tile> = {}): Tile => ({ x, y, terrain: "LAND", ...extra });
const AI = "ai-1"; // Measured: every price multiplier is 1.

/** ai-1 between "rival" (east) and "other" (west), with nothing neutral in reach. */
const boxedIn = [tile(5, 5, { ownerId: AI }), tile(6, 5, { ownerId: "rival" }), tile(4, 5, { ownerId: "other" })];

const evaluate = (options: {
  tiles?: Tile[];
  atPeaceWith?: string[];
  aiScore?: number;
  rivalScore?: number;
  foodSupply?: number;
  context?: Partial<AiDiplomacyContext>;
  ai?: Partial<NonNullable<AiDiplomacySnapshot["player"]>>;
} = {}) => {
  const tiles = options.tiles ?? boxedIn;
  const slots = (FOOD: number) => ({ FOOD, TITANIUM: 0, CRYSTAL: 0, UMBRITE: 0 });
  const snapshot = (playerId: string, score: number, player: Partial<NonNullable<AiDiplomacySnapshot["player"]>> = {}): AiDiplomacySnapshot => ({
    playerId,
    tiles,
    player: { manpower: 900, manpowerCap: 1000, incomePerMinute: 1, gold: 0, ...player },
    worldStatus: { leaderboard: { selfOverall: { id: playerId, tiles: 1, score } } }
  });
  const result = evaluateAiDiplomacy({
    aiPlayerId: AI,
    aiName: "Alden",
    aiSnapshot: snapshot(AI, options.aiScore ?? 100, {
      resourceSlots: { supply: slots(options.foodSupply ?? 10), demand: slots(10) } as never,
      ...options.ai
    }),
    requesterId: "rival",
    requesterSnapshot: snapshot("rival", options.rivalScore ?? 100),
    requesterBrokeTruceWithAi: false,
    requesterTruceBreaksWithOthers: 0,
    requesterBrokeAllianceWithAi: false,
    memory: memory(),
    now: NOW,
    alliesOf: () => [],
    requesterAlliesAtWarWithAi: [],
    aiAtPeaceWith: (playerId) => (options.atPeaceWith ?? ["other"]).includes(playerId),
    ...options.context
  });
  if (!result) throw new Error("no evaluation");
  return result;
};

const FULL_PRICE = 48 * 60;

describe("the AI's last open front", () => {
  // Regression: 13 rolling AI truces on staging (2026-12-23), many between boxed-in Houses at the 2h peace price.
  it("prices a truce that closes it like one it is winning, for 48h of income", () => {
    const result = evaluate();
    expect(result.front).toBe("LAST_FRONT");
    expect(result.pricing.required.truce12).toBe(FULL_PRICE);
    expect(result.pricing.truceParts).toMatchObject({ base: FULL_PRICE, lastFront: true });
    expect(result.reason).toContain("only way Alden can still grow");
  });

  it("keeps the usual price while another rival is still open to attack", () => {
    const result = evaluate({ atPeaceWith: [] });
    expect(result.front).toBe("BOXED_IN");
    expect(result.pricing.required.truce12).toBe(2 * 60);
  });

  it("also covers extending the truce already in force with that rival", () => {
    const result = evaluate({ atPeaceWith: ["other", "rival"] });
    expect(result.front).toBe("LAST_FRONT");
    expect(result.pricing.required.truce12).toBe(FULL_PRICE);
  });

  it("covers a rival that only touches its land at a corner", () => {
    const tiles = [tile(5, 5, { ownerId: AI }), tile(6, 6, { ownerId: "rival" }), tile(4, 5, { ownerId: "other" })];
    expect(evaluate({ tiles }).pricing.required.truce12).toBe(FULL_PRICE);
  });

  it("gives that reason, not that it wants the war over, when it is losing slowly", () => {
    const result = evaluate({ rivalScore: 200, context: { memory: memory({ lastCombatAt: NOW - HOUR, lastPlayerAttackAt: NOW - HOUR, tilesTakenFromAi: 2 }) } });
    expect(result.opinion.war.aiLosing).toBe(true);
    expect(result.pricing.required.truce12).toBeGreaterThanOrEqual(FULL_PRICE);
    expect(result.reason).toContain("only way Alden can still grow");
  });

  it("doesn't charge for the front while overrun, even after paying that rival lately", () => {
    const result = evaluate({
      ai: { manpower: 10, gold: 10_000 },
      context: { memory: memory({ tilesTakenFromAi: 8, recentTilesTakenFromAi: 8, lastPlayerAttackAt: NOW - HOUR, lastCombatAt: NOW - HOUR, aiPaidForPeaceAt: NOW - 13 * HOUR }) }
    });
    expect(result.outlook).toEqual({ kind: "STEADY", overrun: true });
    expect(result.pricing.required.truce12).toBeLessThan(FULL_PRICE);
    expect(result.reason).not.toContain("only way");
  });

  it("holds when the rival outmatches it", () => {
    const result = evaluate({ rivalScore: 200 });
    expect(result.stance.kind).toBe("OUTMATCHED");
    expect(result.pricing.required.truce12).toBe(FULL_PRICE);
  });

  it("holds when the AI is a FOOD slot short", () => {
    const result = evaluate({ foodSupply: 9 });
    expect(result.stance.kind).toBe("WARY");
    expect(result.pricing.required.truce12).toBe(FULL_PRICE);
  });

  it("isn't hidden by a single Insurgent or empty plain tile", () => {
    expect(evaluate({ tiles: [...boxedIn, tile(5, 6, { ownerId: "barbarian-1" })] }).front).toBe("LAST_FRONT");
    expect(evaluate({ tiles: [...boxedIn, tile(5, 6, { reachOwnerId: AI })] }).front).toBe("LAST_FRONT");
  });

  it("is judged open when the snapshot or the peace list can't tell", () => {
    expect(evaluate({ tiles: boxedIn.map(({ terrain: _terrain, ...rest }) => rest as Tile) }).front).toBe("OPEN");
    expect(evaluate({ context: { aiAtPeaceWith: undefined as never } }).front).toBe("BOXED_IN");
  });

  it("still sues for peace, and pays, while being overrun", () => {
    const result = evaluate({
      ai: { manpower: 10, gold: 10_000 },
      context: { memory: memory({ tilesTakenFromAi: 8, recentTilesTakenFromAi: 8, lastPlayerAttackAt: NOW - HOUR, lastCombatAt: NOW - HOUR }) }
    });
    expect(result.outlook.kind).toBe("SUE_FOR_PEACE");
    expect(result.pricing.required.truce12).toBeLessThan(0);
  });

  it("still welcomes a new player on the guide's truce step", () => {
    expect(evaluate({ context: { requesterOnGuideTruceStep: true } }).pricing.required.truce12).toBe(0);
  });
});

describe("atPeaceLookup", () => {
  it("knows bonds of fealty and running truces", () => {
    const atPeace = atPeaceLookup({ allies: ["friend"], activeTruces: [{ otherPlayerId: "truced" }] });
    expect(["friend", "truced", "rival"].map(atPeace)).toEqual([true, true, false]);
  });
});

describe("openFronts", () => {
  const nobody = () => false;
  it("counts a rival touching diagonally, as an attack can go that way", () => {
    expect(openFronts([tile(5, 5, { ownerId: AI }), tile(6, 6, { ownerId: "other" })], AI, "rival", nobody)).toEqual({ rival: false, another: true });
  });
  it("ignores Insurgents, the rival being weighed and Houses at peace", () => {
    const tiles = [tile(5, 5, { ownerId: AI }), tile(6, 6, { ownerId: "barbarian-1" }), tile(6, 5, { ownerId: "rival" }), tile(4, 5, { ownerId: "friend" })];
    expect(openFronts(tiles, AI, "rival", (id) => id === "friend")).toEqual({ rival: true, another: false });
  });
});
