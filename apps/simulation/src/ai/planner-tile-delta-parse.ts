/**
 * Pure parsing helpers for converting wire-format tile-delta JSON fields
 * (townJson/fortJson/observatoryJson/siegeBatteryJson/economicStructureJson)
 * into PlannerTileView structures. Extracted from ai-planner-worker.ts so
 * that file stays within the repo's file-line-limit gate (see AGENTS.md).
 */
import type { EconomicStructureType, FortVariant, Terrain } from "@border-empires/shared";
import { FORT_TIER_LADDER, parseNewcomerProtection, type NewcomerProtection } from "@border-empires/shared";
import type { PlannerTileView } from "./planner-world-view.js";

export type SimulationTileDelta = {
  x: number;
  y: number;
  terrain?: Terrain | undefined;
  resource?: string | undefined;
  dockId?: string | undefined;
  naturalWonderJson?: string | undefined;
  ownerId?: string | undefined;
  ownershipState?: string | undefined;
  afcJson?: string | undefined;
  captureHoldUntil?: number | undefined;
  townJson?: string | undefined;
  fortJson?: string | undefined;
  observatoryJson?: string | undefined;
  musterJson?: string | undefined;
  sabotageJson?: string | undefined;
  siegeBatteryJson?: string | undefined;
  economicStructureJson?: string | undefined;
};

export const parseTownSupport = (
  townJson: string | undefined
): PlannerTileView["town"] | undefined => {
  if (typeof townJson !== "string") return undefined;
  try {
    const parsed = JSON.parse(townJson) as {
      supportMax?: unknown;
      supportCurrent?: unknown;
      type?: unknown;
      name?: unknown;
      populationTier?: unknown;
      population?: unknown;
    };
    return {
      ...parseProtection(townJson),
      ...(typeof parsed.population === "number" && Number.isFinite(parsed.population) ? { population: parsed.population } : {}),
      ...(typeof parsed.supportMax === "number" ? { supportMax: parsed.supportMax } : {}),
      ...(typeof parsed.supportCurrent === "number" ? { supportCurrent: parsed.supportCurrent } : {}),
      ...(parsed.type === "MARKET" || parsed.type === "FARMING" ? { type: parsed.type } : {}),
      ...(typeof parsed.name === "string" ? { name: parsed.name } : {}),
      ...(parsed.populationTier === "SETTLEMENT" ||
      parsed.populationTier === "TOWN" ||
      parsed.populationTier === "CITY" ||
      parsed.populationTier === "GREAT_CITY" ||
      parsed.populationTier === "METROPOLIS"
        ? { populationTier: parsed.populationTier }
        : {})
    };
  } catch {
    return undefined;
  }
};

/** The newcomer protection on a town's or AFC's JSON, so no AI House or Insurgent camp plans on taking it. */
export const parseProtection = (json: string | undefined): { newcomerProtection?: NewcomerProtection } => {
  if (typeof json !== "string") return {};
  try {
    const newcomerProtection = parseNewcomerProtection((JSON.parse(json) as { newcomerProtection?: unknown } | null)?.newcomerProtection);
    return newcomerProtection ? { newcomerProtection } : {};
  } catch {
    return {};
  }
};

export const parseOwnedStructure = (
  raw: string | undefined
): { ownerId?: string; status?: string; type?: string; inactiveReason?: string; disabledUntil?: number } | undefined => {
  if (typeof raw !== "string") return undefined;
  try {
    const parsed = JSON.parse(raw) as { ownerId?: unknown; status?: unknown; type?: unknown; inactiveReason?: unknown; disabledUntil?: unknown };
    return {
      ...(typeof parsed.ownerId === "string" ? { ownerId: parsed.ownerId } : {}),
      ...(typeof parsed.status === "string" ? { status: parsed.status } : {}),
      ...(typeof parsed.type === "string" ? { type: parsed.type } : {}),
      ...(typeof parsed.inactiveReason === "string" ? { inactiveReason: parsed.inactiveReason } : {}),
      ...(typeof parsed.disabledUntil === "number" ? { disabledUntil: parsed.disabledUntil } : {})
    };
  } catch {
    return undefined;
  }
};

/** A fort's tier from its record JSON: tells a Palisade from the Fort tiers (defence-site-score.ts, palisade-removal.ts). */
export const parseFortVariant = (raw: string | undefined): { variant?: FortVariant } => {
  const { variant } = parseSiegeVariant(raw);
  return variant !== undefined && variant in FORT_TIER_LADDER ? { variant: variant as FortVariant } : {};
};

/** A siege engine's tier (`variant`) from its record JSON; the planner's siege coverage reads it. */
export const parseSiegeVariant = (raw: string | undefined): { variant?: string } => {
  if (typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw) as { variant?: unknown };
    return typeof parsed.variant === "string" ? { variant: parsed.variant } : {};
  } catch {
    return {};
  }
};

// A town refinery's stored field anchor rides on the full record JSON
// (tile-delta-stringify-cache.ts stringifies the domain record as-is).
const parseRefineryField = (raw: string): { x: number; y: number; assignedAt: number } | undefined => {
  try {
    const field = (JSON.parse(raw) as { refineryField?: { x?: unknown; y?: unknown; assignedAt?: unknown } }).refineryField;
    return field && typeof field.x === "number" && typeof field.y === "number"
      ? { x: field.x, y: field.y, assignedAt: typeof field.assignedAt === "number" ? field.assignedAt : 0 }
      : undefined;
  } catch {
    return undefined;
  }
};

export const parseEconomicStructure = (
  raw: string | undefined
): PlannerTileView["economicStructure"] | undefined => {
  const parsed = parseOwnedStructure(raw);
  if (!parsed) return undefined;
  const refineryField = raw && raw.includes("refineryField") ? parseRefineryField(raw) : undefined;
  return {
    ...(refineryField ? { refineryField } : {}),
    ...(parsed.ownerId ? { ownerId: parsed.ownerId } : {}),
    ...(parsed.status ? { status: parsed.status } : {}),
    ...(parsed.type ? { type: parsed.type as EconomicStructureType } : {}),
    ...(parsed.inactiveReason ? { inactiveReason: parsed.inactiveReason } : {}),
    ...(parsed.disabledUntil !== undefined ? { disabledUntil: parsed.disabledUntil } : {})
  };
};
