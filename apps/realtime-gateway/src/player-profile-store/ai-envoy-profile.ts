import { withAiEnvoyShown, type AiEnvoyShownRecord } from "@border-empires/shared";

// The Houses whose first-contact card this player has had this Sector Contest (shared
// ai-envoy.ts, AI or human), written only by the gateway when it sends one or seeds them. Another season
// replaces the set; it is bounded by AI_ENVOY_MAX_SHOWN, oldest dropped first.

/** The envoy fields of `existing`, carried forward by every in-memory profile write. */
export const aiEnvoyShownFields = (existing: AiEnvoyShownRecord | undefined): AiEnvoyShownRecord => ({
  ...(existing?.aiEnvoyShownIds ? { aiEnvoyShownIds: existing.aiEnvoyShownIds } : {}),
  ...(existing?.aiEnvoyShownSeasonId ? { aiEnvoyShownSeasonId: existing.aiEnvoyShownSeasonId } : {})
});

/** The stored fields after recording `houseIds` as met, and how many old entries the cap dropped. */
export const recordedAiEnvoyFields = (
  existing: AiEnvoyShownRecord | undefined,
  houseIds: string | readonly string[],
  seasonId: string
): { fields: Required<AiEnvoyShownRecord>; evicted: number } => {
  const next = withAiEnvoyShown(existing, seasonId, houseIds);
  return { fields: { aiEnvoyShownIds: next.ids, aiEnvoyShownSeasonId: next.seasonId }, evicted: next.evicted };
};
