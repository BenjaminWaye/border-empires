import type { ClientState } from "../client-state/client-state.js";
import { showSovereignSiegeEngineStrikeOverlay } from "../client-sovereign-siege-engine-strike-announcement/client-sovereign-siege-engine-strike-announcement.js";
import { fetchSovereignSiegeEngineStrikeHistory } from "../client-sovereign-siege-engine-strike-history/client-sovereign-siege-engine-strike-history.js";
import { playWorldbreakerScreenFlicker } from "../client-worldbreaker-shot/worldbreaker-screen-flicker.js";
import { WORLDBREAKER_IMPACT_SEC } from "../client-worldbreaker-shot/worldbreaker-shot-timeline.js";

/** The popup and feed line wait for the dust to settle a moment after impact. */
const NEWS_AFTER_IMPACT_MS = 900;

type FeedEntryInput = { text: string; type?: string; severity?: string; at?: number; focusX?: number; focusY?: number; actionLabel?: string };

export type SovereignSiegeEngineStrikeAnnouncementDeps = {
  state: ClientState;
  appendFeedEntry: (entry: FeedEntryInput) => void;
  requestViewRefresh: (radius?: number, force?: boolean) => void;
  /** Defaults to setTimeout; tests pass their own. */
  schedule?: (task: () => void, delayMs: number) => void;
  /** Defaults to the real full-screen flicker; tests pass their own. */
  playScreenFlicker?: () => void;
};

const finiteNumber = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** The feed line for a shot: what it destroyed, or that it hit open ground. */
export const worldbreakerFeedText = (info: { casterName: string; targetOwnerName: string; townName: string; populationLost: number; townDestroyed: boolean }): string => {
  const place = info.targetOwnerName ? `${info.targetOwnerName}'s ${info.townName || "land"}` : info.townName || "open ground";
  if (info.townDestroyed) return `${info.casterName}'s Worldbreaker Shot wiped ${place} off the map — ${info.populationLost.toLocaleString()} lives lost.`;
  if (info.populationLost > 0) return `${info.casterName}'s Worldbreaker Shot cratered ${place} — ${info.populationLost.toLocaleString()} lives lost.`;
  return `${info.casterName}'s Worldbreaker Shot cratered ${place}.`;
};

// Applies a live SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT broadcast (client-network.ts),
// sent as a Worldbreaker Shot starts charging: dedupes by strikeId, records it
// into the 12h history list, and starts the shot for this player — the charge
// at the engine, the shell at the target, the world shake and the screen flicker, all on
// worldbreaker-shot-timeline.ts — then, once it has landed, shows the
// destruction popup and logs a feed toast. Pulled out of client-network.ts
// (already over this repo's 500-line file-size gate) to keep that file's SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT handling
// to a single call.
export const applySovereignSiegeEngineStrikeAnnouncement = (msg: Record<string, unknown>, deps: SovereignSiegeEngineStrikeAnnouncementDeps): void => {
  const strikeId = typeof msg.strikeId === "string" ? msg.strikeId : "";
  if (!strikeId || deps.state.sovereignSiegeEngineStrikeSeenIds.has(strikeId)) return;

  const occurredAt = typeof msg.occurredAt === "number" ? msg.occurredAt : Date.now();
  const targetX = Number(msg.targetX ?? -1);
  const targetY = Number(msg.targetY ?? -1);
  const casterName = (msg.casterName as string | undefined) || "Unknown Empire";
  // Empty when the shot hit unclaimed ground.
  const targetOwnerName = typeof msg.targetOwnerName === "string" ? msg.targetOwnerName : "";
  const townName = (msg.townName as string | undefined) || "";
  const populationTier = (msg.populationTier as "SETTLEMENT" | "TOWN" | "CITY" | "GREAT_CITY" | "METROPOLIS" | undefined) ?? "TOWN";
  const populationLost = Number(msg.populationLost ?? 0);
  const townDestroyed = msg.townDestroyed === true;
  const sourceX = finiteNumber(msg.sourceX);
  const sourceY = finiteNumber(msg.sourceY);

  deps.state.sovereignSiegeEngineStrikeSeenIds.add(strikeId);
  deps.state.sovereignSiegeEngineStrikeAnnouncements.unshift({
    strikeId, occurredAt, casterName, targetX, targetY, townName, populationTier, populationLost, targetOwnerName
  });
  deps.state.sovereignSiegeEngineStrikeAnnouncements = deps.state.sovereignSiegeEngineStrikeAnnouncements.slice(0, 50);
  const queuedAt = Date.now();
  if (sourceX !== undefined && sourceY !== undefined) deps.state.sovereignSiegeEngineChargeFxQueue.push({ x: sourceX, y: sourceY, queuedAt });
  if (targetX >= 0 && targetY >= 0) deps.state.sovereignSiegeEngineStrikeFxQueue.push({ x: targetX, y: targetY, queuedAt });
  deps.state.sovereignSiegeEngineStrikeShakeQueue.push({ strikeId, queuedAt });
  // A page overlay, so it covers the 2D and 3D maps alike.
  (deps.playScreenFlicker ?? playWorldbreakerScreenFlicker)();
  const schedule = deps.schedule ?? ((task: () => void, delayMs: number) => void setTimeout(task, delayMs));
  schedule(() => {
    deps.appendFeedEntry({
      text: worldbreakerFeedText({ casterName, targetOwnerName, townName, populationLost, townDestroyed }),
      type: "combat",
      severity: "error",
      at: Date.now(),
      focusX: targetX,
      focusY: targetY,
      actionLabel: "Center"
    });
    showSovereignSiegeEngineStrikeOverlay({
      x: targetX,
      y: targetY,
      townName,
      populationTier,
      populationLost,
      townDestroyed,
      casterName,
      targetOwnerName,
      onJumpToTarget: () => {
        deps.state.camX = targetX;
        deps.state.camY = targetY;
        deps.state.camSubX = 0;
        deps.state.camSubY = 0;
        deps.state.selected = { x: targetX, y: targetY };
        deps.requestViewRefresh(2, true);
      }
    });
  }, WORLDBREAKER_IMPACT_SEC * 1000 + NEWS_AFTER_IMPACT_MS);
};

// Silent backfill of up to the last 12h of strikes this client may have
// missed while offline — called on every INIT (first connect and each
// reconnect). No feed toast, popup, or shake replay for backfilled entries.
export const backfillSovereignSiegeEngineStrikeHistory = (state: ClientState, wsUrl: string, renderHud: () => void): void => {
  void fetchSovereignSiegeEngineStrikeHistory(wsUrl).then((records) => {
    let changed = false;
    for (const record of records) {
      if (state.sovereignSiegeEngineStrikeSeenIds.has(record.strikeId)) continue;
      state.sovereignSiegeEngineStrikeSeenIds.add(record.strikeId);
      state.sovereignSiegeEngineStrikeAnnouncements.push(record);
      changed = true;
    }
    if (!changed) return;
    state.sovereignSiegeEngineStrikeAnnouncements.sort((a, b) => b.occurredAt - a.occurredAt);
    state.sovereignSiegeEngineStrikeAnnouncements = state.sovereignSiegeEngineStrikeAnnouncements.slice(0, 50);
    renderHud();
  });
};
