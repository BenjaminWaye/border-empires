// At boot, bonds and offers stored without a liege (before 2026-11-29) are
// given one once and persisted (social-state-legacy-lieges.ts). It waits for
// the season leaderboard so the larger House becomes liege; if the board
// never arrives it settles anyway on the id tie-break, so no bond is left
// reading as between equals. Either way the choice is stored and never
// re-derived. Then every bond is synced to the simulation with its liege
// (it awards Diplomatic Dominance to a realm's top liege, owner 2026-11-30),
// which also fills in bonds the simulation learned of before it was told lieges.
import type { SeasonSizes } from "../ai-diplomacy-stance/ai-alliance-bloc.js";
import type { SocialState } from "../social-state/social-state-types.js";
import { fealtyLookupFromSizes } from "./alliance-fealty-lookup.js";

export const LEGACY_LIEGE_RETRY_MS = 30_000;
export const LEGACY_LIEGE_MAX_ATTEMPTS = 10;

export const settleLegacyLiegesAtBoot = (deps: {
  socialState: Pick<SocialState, "settleLegacyLieges"> & Partial<Pick<SocialState, "alliancePairs">>;
  /** Resends one bond to the simulation (its liege is attached by the sync). */
  syncAlliance?: (input: { playerId: string; targetPlayerId: string; allied: true }) => Promise<boolean>;
  leaderboard: () => Promise<SeasonSizes | undefined>;
  recordGatewayEvent: (level: "info" | "warn", event: string, payload?: Record<string, unknown>) => void;
  schedule?: (run: () => void, ms: number) => void;
  retryMs?: number;
  maxAttempts?: number;
}): Promise<void> => {
  const schedule = deps.schedule ?? ((run, ms) => { setTimeout(run, ms).unref?.(); });
  const maxAttempts = deps.maxAttempts ?? LEGACY_LIEGE_MAX_ATTEMPTS;
  return new Promise((resolve) => {
    const attempt = async (n: number): Promise<void> => {
      const sizes = await deps.leaderboard().catch(() => undefined);
      if (!sizes && n < maxAttempts) {
        schedule(() => void attempt(n + 1), deps.retryMs ?? LEGACY_LIEGE_RETRY_MS);
        return;
      }
      const settled = deps.socialState.settleLegacyLieges(fealtyLookupFromSizes(() => sizes));
      // Logged even at zero, so a run that found nothing to settle is visible too.
      deps.recordGatewayEvent(sizes ? "info" : "warn", "gateway_legacy_lieges_settled", { ...settled, bySize: Boolean(sizes), attempts: n });
      let synced = 0, failed = 0;
      for (const [playerId, targetPlayerId] of deps.syncAlliance ? deps.socialState.alliancePairs?.() ?? [] : []) {
        if (await deps.syncAlliance!({ playerId, targetPlayerId, allied: true }).catch(() => false)) synced += 1;
        else failed += 1;
      }
      if (deps.syncAlliance) deps.recordGatewayEvent(failed ? "warn" : "info", "gateway_alliance_lieges_synced", { synced, failed });
      resolve();
    };
    void attempt(1);
  });
};
