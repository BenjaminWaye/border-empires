// §20: generic event type + text + timestamp, explicitly not hardcoded to
// just the two launch event types (town-lost, Imperial Exchange Levy) — the
// plan's own framing is "we will fill it with more things" (monument
// first-part broadcasts, Ancient Ruins discoveries, tech completions, etc.).
// Extracted out of index.ts (that file is at the repo's 500-line cap and may
// not grow) -- a pure code move plus the WAYSTATION_ACTIVATED addition.
import type { WaystationGoldTier, WaystationGrantedEffect } from "@border-empires/shared";

export type PlayerEventLogEntryType =
  | "TOWN_LOST"
  // The owner lost an AFC (captured or destroyed); named apart from towns.
  | "AFC_LOST"
  | "IMPERIAL_EXCHANGE_LEVY_HIT"
  | "IMPERIAL_EXCHANGE_LEVY_CAST"
  | "MONUMENT_CLAIMED"
  | "MONUMENT_LOST_TO_RIVAL"
  | "MONUMENT_CONSTRUCTION_STARTED"
  | "NATURAL_WONDER_CLAIMED"
  | "WAYSTATION_ACTIVATED"
  | "OCCUPATION_SURVEY"
  // An ADVANCE muster flag finished clearing its area:
  // no hostile tiles are left within range of the flag.
  | "AREA_CLEARED"
  // A MARCH muster flag took its target and holds there, awaiting orders.
  | "MARCH_COMPLETE"
  // The House earned an achievement badge (shared achievements.ts).
  | "ACHIEVEMENT_EARNED";

// Structured fields a WAYSTATION_ACTIVATED entry carries alongside the flat
// text/x/y every entry has, so the client can render the same rich
// activation popup it shows for a live activation (see
// client-waystation-activation.ts's WaystationActivationInfo) instead of
// just a plain feed line when the player catches up after being offline.
export type PlayerEventLogWaystationFields = {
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
};

export type PlayerOccupationSurveyFields = {
  surveyResource?: "TITANIUM" | "UMBRITE" | "GEMS";
  surveySignature?: "BLACKWOOD_CANOPY" | "FERROUS_DUST" | "REFRACTIVE_GROUND";
  surveyX?: number;
  surveyY?: number;
  bearing?: string;
  distanceBand?: "NEAR" | "MID" | "FAR";
  confidence?: "LOW" | "MEDIUM" | "HIGH";
};

export type PlayerEventLogEntry = {
  id: string;
  type: PlayerEventLogEntryType;
  text: string;
  occurredAt: number;
  // Optional tile the event happened at, so the client can offer a "Go to
  // tile" button. Optional because not every event type is tile-scoped.
  x?: number;
  y?: number;
} & PlayerEventLogWaystationFields & PlayerOccupationSurveyFields;

export const PLAYER_EVENT_LOG_MAX_ENTRIES = 50;

// Mutates player.eventLog in place (push + cap), matching the codebase's
// existing "grow a bounded array on the player object" convention. Kept
// dependency-free (game-domain has no simulation-runtime imports) so both
// the simulation and, if ever needed, tooling can share one implementation
// instead of drifting into two copies of "append and trim."
export const appendPlayerEventLogEntry = (
  player: { eventLog?: PlayerEventLogEntry[] },
  input: { type: PlayerEventLogEntryType; text: string; occurredAt: number; x?: number; y?: number } & PlayerEventLogWaystationFields & PlayerOccupationSurveyFields
): void => {
  const log = player.eventLog ? [...player.eventLog] : [];
  log.push({
    id: `${input.type}:${input.occurredAt}:${Math.random().toString(36).slice(2, 8)}`,
    type: input.type,
    text: input.text,
    occurredAt: input.occurredAt,
    ...(typeof input.x === "number" && typeof input.y === "number" ? { x: input.x, y: input.y } : {}),
    ...(input.grantedEffect ? { grantedEffect: input.grantedEffect } : {}),
    ...(typeof input.revealedAtX === "number" ? { revealedAtX: input.revealedAtX } : {}),
    ...(typeof input.revealedAtY === "number" ? { revealedAtY: input.revealedAtY } : {}),
    ...(input.grantedTechId ? { grantedTechId: input.grantedTechId } : {}),
    ...(input.grantedResource ? { grantedResource: input.grantedResource } : {}),
    ...(input.grantedTownName ? { grantedTownName: input.grantedTownName } : {}),
    ...(typeof input.grantedTownX === "number" ? { grantedTownX: input.grantedTownX } : {}),
    ...(typeof input.grantedTownY === "number" ? { grantedTownY: input.grantedTownY } : {}),
    ...(typeof input.grantedGold === "number" ? { grantedGold: input.grantedGold } : {}),
    ...(input.grantedGoldTier ? { grantedGoldTier: input.grantedGoldTier } : {}),
    ...(typeof input.grantedManpower === "number" ? { grantedManpower: input.grantedManpower } : {}),
    ...(input.surveyResource ? { surveyResource: input.surveyResource } : {}),
    ...(input.surveySignature ? { surveySignature: input.surveySignature } : {}),
    ...(typeof input.surveyX === "number" ? { surveyX: input.surveyX } : {}),
    ...(typeof input.surveyY === "number" ? { surveyY: input.surveyY } : {}),
    ...(input.bearing ? { bearing: input.bearing } : {}),
    ...(input.distanceBand ? { distanceBand: input.distanceBand } : {}),
    ...(input.confidence ? { confidence: input.confidence } : {})
  });
  player.eventLog = log.length > PLAYER_EVENT_LOG_MAX_ENTRIES ? trimKeepingSurveyReports(log) : log;
};

// OCCUPATION_SURVEY entries are standing intelligence (at most one per
// strategic resource, see occupation-survey.ts), not feed history: the
// client reads them back as "Titanium likely nearby". Dropping them with the
// oldest feed lines erased that intelligence within minutes, so the cap
// evicts the oldest *other* entries instead. Total size stays capped.
const trimKeepingSurveyReports = (log: PlayerEventLogEntry[]): PlayerEventLogEntry[] => {
  let toDrop = log.length - PLAYER_EVENT_LOG_MAX_ENTRIES;
  return log.filter((entry) => {
    if (toDrop > 0 && entry.type !== "OCCUPATION_SURVEY") {
      toDrop -= 1;
      return false;
    }
    return true;
  });
};

/** Per-player achievement counters and earned times (ms), saved with the player. */
export type PlayerAchievementState = {
  campsCleared?: number;
  tilesTakenInBattle?: number;
  structuresBuilt?: number;
  earned?: Partial<Record<import("@border-empires/shared").AchievementId, number>>;
};
