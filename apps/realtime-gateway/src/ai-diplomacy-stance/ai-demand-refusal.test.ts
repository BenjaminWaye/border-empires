// Owner 2026-11-29 (first-15 round 4): refusing a Warlike or Vengeful House's first-contact demand
// lowers its attitude toward the player by exactly one step, through the AI's own opinion and memory.
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { attitudeForScore } from "@border-empires/shared";

import { createAiDiplomacyMemory, type DiplomacyMemoryView } from "../ai-diplomacy-memory/ai-diplomacy-memory.js";
import type { StoredDiplomacyMemoryPair } from "../ai-diplomacy-memory/ai-diplomacy-memory-record.js";
import { applyAiDiplomacyMemorySchema, loadAiDiplomacyMemory, writeAiDiplomacyMemory } from "../social-store/social-store-ai-diplomacy-memory.js";
import { AI_TEMPERAMENTS } from "./ai-diplomacy-temperament.js";
import { ATTITUDE_RANK, computeAiOpinion, DEMAND_REFUSAL_GRUDGE_MS, oneAttitudeStepPenalty } from "./ai-diplomacy-opinion.js";

type Db = { exec(sql: string): void; prepare(sql: string): { all(...args: unknown[]): unknown[]; run(...args: unknown[]): unknown } };
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as { DatabaseSync: new (path: string) => Db };

const NOW = 10_000_000;
const memory: DiplomacyMemoryView = { tilesTakenFromAi: 0, tilesTakenByAi: 0, battles: 0, truceDeals: 0, goodwillCoin: 0, lastPlayerAttackAt: undefined, lastCombatAt: undefined, aiAlreadyPaidThisWar: false };
const opinion = (view: DiplomacyMemoryView, now = NOW, goodwill = 0) => computeAiOpinion({
  stanceKind: "WARY", memory: { ...view, goodwillCoin: goodwill }, requesterBrokeTruceWithAi: false, requesterTruceBreaksWithOthers: 0,
  requesterBrokeAllianceWithAi: false, bordersTouch: false, incomePerHour: 60, temperament: AI_TEMPERAMENTS.WARLIKE, now
});

describe("oneAttitudeStepPenalty", () => {
  it("drops any score exactly one attitude, from either edge of its band", () => {
    for (const score of [60, 25, 24, 10, 9, -14, -15, -39]) {
      const lowered = attitudeForScore(score + oneAttitudeStepPenalty(score));
      expect(ATTITUDE_RANK[lowered], `score ${score}`).toBe(ATTITUDE_RANK[attitudeForScore(score)] - 1);
    }
    expect(oneAttitudeStepPenalty(-40)).toBe(0);
  });
});

describe("a refused demand in the AI's opinion", () => {
  it("lowers the attitude one step for a day, whatever it was", () => {
    for (const goodwill of [0, 200, 2_000]) {
      const before = opinion(memory, NOW, goodwill);
      const after = opinion({ ...memory, demandRefusedAt: NOW - 1_000 }, NOW, goodwill);
      expect(ATTITUDE_RANK[after.attitude]).toBe(ATTITUDE_RANK[before.attitude] - 1);
      expect(after.modifiers.at(-1)?.label).toBe("You refused our demand");
    }
    expect(opinion({ ...memory, demandRefusedAt: NOW - DEMAND_REFUSAL_GRUDGE_MS }).attitude).toBe(opinion(memory).attitude);
  });
});

describe("the AI's memory of a refused demand", () => {
  it("is recorded once and survives a restart through the social store", () => {
    const saved: StoredDiplomacyMemoryPair[] = [];
    const mem = createAiDiplomacyMemory({ now: () => NOW, isAi: (id) => id.startsWith("ai-"), sink: { save: (pair) => saved.push(pair), remove: () => undefined } });
    expect(mem.recordDemandRefused("ai-3", "p1")).toBe(true);
    expect(mem.recordDemandRefused("ai-3", "p1")).toBe(false);
    expect(mem.view("ai-3", "p1").demandRefusedAt).toBe(NOW);

    const db = new DatabaseSync(":memory:");
    applyAiDiplomacyMemorySchema(db as never);
    writeAiDiplomacyMemory(db as never, [saved.at(-1)!], []);
    const restored = createAiDiplomacyMemory({ now: () => NOW + 60_000, isAi: (id) => id.startsWith("ai-"), initial: loadAiDiplomacyMemory(db as never) });
    expect(restored.view("ai-3", "p1").demandRefusedAt).toBe(NOW);
  });

  it("adds its column to a table made before it", () => {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE social_ai_diplomacy_memory (ai_player_id TEXT NOT NULL, player_id TEXT NOT NULL, tiles_taken_from_ai REAL NOT NULL,
      tiles_taken_from_ai_at REAL NOT NULL, tiles_taken_by_ai REAL NOT NULL, tiles_taken_by_ai_at REAL NOT NULL, recent_tiles_taken_from_ai REAL NOT NULL,
      recent_tiles_taken_from_ai_at REAL NOT NULL, recent_tiles_taken_by_ai REAL NOT NULL, recent_tiles_taken_by_ai_at REAL NOT NULL, battles REAL NOT NULL,
      battles_at REAL NOT NULL, truce_deals REAL NOT NULL, truce_deals_at REAL NOT NULL, goodwill_coin REAL NOT NULL, goodwill_coin_at REAL NOT NULL,
      last_player_attack_at INTEGER, last_combat_at INTEGER, ai_paid_for_peace_at INTEGER, touched_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      PRIMARY KEY (ai_player_id, player_id))`);
    applyAiDiplomacyMemorySchema(db as never);
    applyAiDiplomacyMemorySchema(db as never);
    expect((db.prepare("PRAGMA table_info(social_ai_diplomacy_memory)").all() as Array<{ name: string }>).some((column) => column.name === "demand_refused_at")).toBe(true);
  });
});
