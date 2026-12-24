// Fixtures shared by the seeded AI responder's tests (split out to keep each
// test file under the 500-line limit).
import { vi } from "vitest";

import type { PlayerSubscriptionSnapshot } from "@border-empires/sim-protocol";

import type { SocialAllianceRequest, SocialTruceRequest } from "../social-state/social-state.js";
import type { AiDiplomacyContext } from "../ai-diplomacy-stance/ai-diplomacy-evaluation.js";

export const NOW = 10_000_000;
export const quietContext = (overrides: Partial<AiDiplomacyContext["memory"]> = {}, context: Partial<AiDiplomacyContext> = {}): AiDiplomacyContext => ({
  requesterBrokeTruceWithAi: false,
  aiAtPeaceWith: () => false,
  requesterTruceBreaksWithOthers: 0, requesterBrokeAllianceWithAi: false,
  memory: {
    tilesTakenFromAi: 0,
    tilesTakenByAi: 0,
    battles: 0,
    truceDeals: 0,
    goodwillCoin: 0,
    lastPlayerAttackAt: undefined,
    lastCombatAt: undefined,
    aiAlreadyPaidThisWar: false,
    ...overrides
  },
  now: NOW,
  alliesOf: () => [],
  requesterAlliesAtWarWithAi: [],
  ...context
});

export const AI_ID = "ai-1";
export const HUMAN_ID = "human-1";
/** Fought a day ago (outside the 6h war window): neighbours still pay the 12h neighbour price. */
export const foughtLately = () => quietContext({ lastCombatAt: NOW - 12 * 60 * 60_000, lastPlayerAttackAt: NOW - 12 * 60 * 60_000 });

export const baseRequest: SocialTruceRequest = {
  id: "req-1",
  fromPlayerId: HUMAN_ID,
  toPlayerId: AI_ID,
  createdAt: 0,
  expiresAt: 999_999,
  durationHours: 24,
  fromName: "Human",
  toName: "Alden Vale"
};

export const allianceRequest: SocialAllianceRequest = { id: "alliance-1", fromPlayerId: HUMAN_ID, toPlayerId: AI_ID, createdAt: 0, fromName: "Human", toName: "Alden Vale" };

export type SnapshotOptions = {
  manpower: number;
  manpowerCap?: number;
  score?: number;
  gold?: number;
  incomePerMinute?: number;
  tiles?: PlayerSubscriptionSnapshot["tiles"];
  /** Leaderboard tile counts by player id (the alliance bloc-lead check reads these). */
  leaderboardTiles?: Record<string, number>;
};

export const snapshotFor = (playerId: string, options: SnapshotOptions): PlayerSubscriptionSnapshot =>
  ({
    playerId,
    tiles: options.tiles ?? [],
    player: {
      manpower: options.manpower,
      gold: options.gold ?? 0,
      incomePerMinute: options.incomePerMinute ?? 1,
      ...(options.manpowerCap !== undefined ? { manpowerCap: options.manpowerCap } : {})
    },
    ...(options.score !== undefined
      ? {
          worldStatus: {
            leaderboard: {
              selfOverall: { score: options.score },
              overall: Object.entries(options.leaderboardTiles ?? {}).map(([id, tiles]) => ({ id, tiles }))
            }
          }
        }
      : {})
  }) as unknown as PlayerSubscriptionSnapshot;

// AI at (0,0) and the human at (1,0): their borders touch.
export const touchingTiles = [
  { x: 0, y: 0, ownerId: AI_ID },
  { x: 1, y: 0, ownerId: HUMAN_ID }
] as PlayerSubscriptionSnapshot["tiles"];

export const okResult = () => ({ ok: true as const, notifyPlayerIds: [HUMAN_ID, AI_ID], payloadsByPlayerId: new Map<string, unknown[]>() });

export const makeDeps = (aiSnapshot: PlayerSubscriptionSnapshot | undefined, requesterSnapshot?: PlayerSubscriptionSnapshot, context = quietContext()) => {
  const acceptTruce = vi.fn().mockResolvedValue(okResult());
  const rejectTruce = vi.fn().mockReturnValue(okResult());
  const acceptAlliance = vi.fn().mockResolvedValue(okResult());
  const requestTruce = vi.fn().mockReturnValue(okResult());
  const requestAlliance = vi.fn().mockReturnValue(okResult());
  const rejectAlliance = vi.fn().mockReturnValue(okResult());
  const syncAllianceToSimulation = vi.fn().mockResolvedValue(true);
  const syncTruceToSimulation = vi.fn().mockResolvedValue(true);
  return {
    deps: {
      seededAiPlayerIds: new Set([AI_ID]),
      fetchPlayerSnapshot: async (playerId: string) => (playerId === AI_ID ? aiSnapshot : undefined),
      requesterSnapshot: async () => requesterSnapshot,
      diplomacyContext: () => context,
      hasLiveSocket: () => false,
      acceptTruce,
      rejectTruce,
      acceptAlliance,
      rejectAlliance,
      requestTruce,
      requestAlliance,
      syncPlayers: () => ({ payloadsByPlayerId: new Map() }),
      fanoutPlayerPayloads: () => {},
      recordGatewayEvent: () => {},
      syncTruceToSimulation,
      syncAllianceToSimulation
    },
    acceptTruce,
    rejectTruce,
    acceptAlliance,
    rejectAlliance,
    requestTruce,
    requestAlliance,
    syncTruceToSimulation,
    syncAllianceToSimulation
  };
};
