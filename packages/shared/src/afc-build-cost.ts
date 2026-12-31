import { techGoldCostForResearchedCount } from "./tech-economy.js";

/** The first additional AFC costs the same as a player's ninth Manifest. */
export const AFC_BUILD_COST_ANCHOR_TECH_COUNT = 8;
export const AFC_BUILD_COST_GROWTH = 2;

/** Coin price for the next AFC, based on all AFCs currently owned (including captured ones). */
export const afcBuildCost = (ownedAfcCount: number): number =>
  techGoldCostForResearchedCount(AFC_BUILD_COST_ANCHOR_TECH_COUNT) * AFC_BUILD_COST_GROWTH ** Math.max(0, ownedAfcCount - 1);

/**
 * Replacing a lost AFC costs one flat price. It used to rise by 10 for every AFC lost anywhere
 * on the planet, so Planetary Defense raids priced newcomers out (160 Coin seen in Playtest Run 4).
 */
export const AFC_REPLACEMENT_COST = 20;
export const afcReplacementCost = (): number => AFC_REPLACEMENT_COST;
export const AFC_REPLACEMENT_DELIVERY_MS = 60_000;

/** Where the last AFC was lost, and to whom (absent when it was destroyed rather than captured). */
export interface AfcLostAt { x: number; y: number; captorId?: string }

/** A saved or received `lostAt`; undefined when absent (a save from before it existed) or malformed. */
export const parseAfcLostAt = (value: unknown): AfcLostAt | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const { x, y, captorId } = value as { x?: unknown; y?: unknown; captorId?: unknown };
  if (typeof x !== "number" || !Number.isInteger(x) || typeof y !== "number" || !Number.isInteger(y)) return undefined;
  return { x, y, ...(typeof captorId === "string" && captorId ? { captorId: captorId.slice(0, 200) } : {}) };
};

/** One delivery per player; no history or timer cache is persisted. */
export interface AfcRecoveryState {
  globalLosses: number;
  requiredSince?: number;
  /** Set with requiredSince when the last AFC is lost, and cleared with it. */
  lostAt?: AfcLostAt;
  pending?: { x: number; y: number; arrivesAt: number; cost: number; commandId: string };
  cancellation?: string;
}
