// Server-pushed "what happened
// while I was away" events. These no longer render their own panel — every
// entry is folded into the Activity Feed (see appendFeedEntry usage in
// client-network.ts) so players have one place to look, not two.
import type { WaystationGoldTier, WaystationGrantedEffect } from "@border-empires/shared";
import { pushFeedEntry, type FeedMutableState } from "./client-alerts/client-alerts.js";
import { occupationSurveyController } from "./client-occupation-survey.js";
import { markWaystationActivationsSeenFromEventLog } from "./client-waystation-activation/client-waystation-activation-catchup.js";
import type { FeedSeverity, FeedType } from "./client-types.js";

export type ClientEventLogEntry = {
  id: string;
  type: string;
  text: string;
  occurredAt: number;
  x?: number;
  y?: number;
  // WAYSTATION_ACTIVATED only -- see client-waystation-activation-catchup.ts,
  // which reads these to render the same rich popup a live activation gets.
  grantedEffect?: WaystationGrantedEffect;
  revealedAtX?: number;
  revealedAtY?: number;
  grantedTechId?: string;
  grantedResource?: "FOOD" | "TITANIUM" | "CRYSTAL" | "UMBRITE";
  grantedTownName?: string;
  grantedTownX?: number;
  grantedTownY?: number;
  grantedGold?: number;
  grantedGoldTier?: WaystationGoldTier;
  grantedManpower?: number;
  surveyResource?: "TITANIUM" | "UMBRITE" | "GEMS";
  surveySignature?: "BLACKWOOD_CANOPY" | "FERROUS_DUST" | "REFRACTIVE_GROUND";
  surveyX?: number;
  surveyY?: number;
  bearing?: string;
  distanceBand?: "NEAR" | "MID" | "FAR";
  confidence?: "LOW" | "MEDIUM" | "HIGH";
};

// How each server event-log type should read in the Activity Feed.
const FEED_MAPPING_BY_EVENT_TYPE: Record<string, { type: FeedType; severity: FeedSeverity }> = {
  TOWN_LOST: { type: "combat", severity: "error" },
  AFC_LOST: { type: "combat", severity: "error" },
  IMPERIAL_EXCHANGE_LEVY_HIT: { type: "combat", severity: "warn" },
  IMPERIAL_EXCHANGE_LEVY_CAST: { type: "combat", severity: "info" },
  MONUMENT_CLAIMED: { type: "tech", severity: "success" },
  MONUMENT_LOST_TO_RIVAL: { type: "combat", severity: "warn" },
  MONUMENT_CONSTRUCTION_STARTED: { type: "tech", severity: "info" },
  NATURAL_WONDER_CLAIMED: { type: "tech", severity: "success" },
  WAYSTATION_ACTIVATED: { type: "tech", severity: "success" },
  OCCUPATION_SURVEY: { type: "tech", severity: "success" },
  AREA_CLEARED: { type: "combat", severity: "success" },
  MARCH_COMPLETE: { type: "combat", severity: "success" },
  ACHIEVEMENT_EARNED: { type: "mission", severity: "success" }
};
const DEFAULT_FEED_MAPPING: { type: FeedType; severity: FeedSeverity } = { type: "info", severity: "info" };

export const feedMappingForEventType = (type: string): { type: FeedType; severity: FeedSeverity } =>
  FEED_MAPPING_BY_EVENT_TYPE[type] ?? DEFAULT_FEED_MAPPING;

export type EventLogFeedEntry = {
  text: string;
  type: FeedType;
  severity: FeedSeverity;
  at: number;
  focusX?: number;
  focusY?: number;
  actionLabel?: string;
  feedOnly: true;
};

// Converts a server eventLog entry into the shape appendFeedEntry expects,
// adding a "Go to tile" button whenever the server supplied coordinates.
// `presentSurvey: false` (login backfill) keeps a survey clue without popping its card.
export const feedEntryForEventLogEntry = (entry: ClientEventLogEntry, presentSurvey = true): EventLogFeedEntry => {
  occupationSurveyController.record(entry, presentSurvey);
  const { type, severity } = feedMappingForEventType(entry.type);
  return {
    text: entry.text,
    type,
    severity,
    // Server event history (live or login backfill), not a reply to a click.
    feedOnly: true,
    at: entry.occurredAt,
    ...(typeof entry.surveyX === "number" && typeof entry.surveyY === "number"
      ? { focusX: entry.surveyX, focusY: entry.surveyY, actionLabel: "View survey" }
      : typeof entry.x === "number" && typeof entry.y === "number"
        ? { focusX: entry.x, focusY: entry.y, actionLabel: "Go to tile" }
      : {})
  };
};

// On first sync after (re)login, backfill the Activity Feed with recent
// history instead of silently discarding it — see client-network.ts's
// eventLogFeedSeenIds handling for the "don't re-backfill on later syncs" half.
// Kept even though the new Activity dashboard (client-activity-dashboard/)
// now covers combat/territory/gold history better: the dashboard is Phase-1
// scoped and doesn't yet cover town/waystation/monument/survey event types
// (Phase 2, personal-impact-log), so this remains the only catch-up path for
// those until that lands (docs/activity-dashboard-plan.md §3.1: "retain it
// while those consumers migrate, then remove only after explicit replacement
// tests pass").
export const FEED_BACKFILL_WINDOW_MS = 24 * 60 * 60 * 1000;

export const seedFeedFromEventLog = (
  state: FeedMutableState & { me?: string },
  incomingEventLog: ClientEventLogEntry[],
  nowMs: number = Date.now()
): void => {
  // A first sync is a backfill: its waystation and survey cards stay quiet (the feed lines below say what happened).
  if (state.me) markWaystationActivationsSeenFromEventLog(incomingEventLog, { me: state.me });
  for (const entry of incomingEventLog) occupationSurveyController.record(entry, false);
  const cutoff = nowMs - FEED_BACKFILL_WINDOW_MS;
  const toBackfill = incomingEventLog.filter((entry) => entry.occurredAt >= cutoff).sort((a, b) => a.occurredAt - b.occurredAt);
  for (const entry of toBackfill) pushFeedEntry(state, feedEntryForEventLogEntry(entry, false));
};
