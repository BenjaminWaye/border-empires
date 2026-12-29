// Rolling in-memory log of combat manpower losses, captured from
// buildLockedCombatResolution (runtime-combat-support.ts) every time an
// ATTACK resolves with a nonzero manpower cost. Feeds the /api/activity
// aggregations (computeManpowerLostTotal24h, computeBiggestBattle24h) in
// ./combat-manpower-log-aggregations.ts. Deliberately mirrors
// territory-flip-log.ts's structure and bounding rationale exactly -- same
// kind of pure rolling activity feed, same reasons it's not snapshot state (see
// docs/agents/state-and-persistence-discipline.md): rebuilt empty on
// restart is fine since nothing downstream reads past the log's own window (36h, for a player's Chronicle; the 24h figures filter it with lastDayEntries).
import { PERSONAL_ACTIVITY_WINDOW_MS } from "@border-empires/game-domain";
import type { FortVariant } from "@border-empires/shared";

export const COMBAT_MANPOWER_WINDOW_MS = PERSONAL_ACTIVITY_WINDOW_MS;
export const COMBAT_MANPOWER_LOG_MAX_ENTRIES = 50_000;

export type CombatManpowerLoss = {
  attackerId: string;
  defenderId: string | undefined;
  attackerWon: boolean;
  manpowerLoss: number;
  x: number;
  y: number;
  at: number;
  /** Gold credited to the attacker from a resolved settled-tile capture, 0 otherwise. */
  pillagedGold: number;
  /** Gold removed from the defender by the same capture, 0 otherwise. */
  defenderGoldLoss: number;
  /** Whether the target tile was SETTLED at the moment of resolution. */
  targetWasSettled: boolean;
  /**
   * The fortification actually defending the target when the attack was
   * rolled at launch (active, owned by the defender, not dormant -- same gate
   * as the combat roll itself), or
   * undefined for an unfortified tile. Feeds the personal timeline's siege
   * cards ("your Palisade held off 4 assaults").
   */
  defenseVariant?: FortVariant;
  /**
   * The attacker's launch tile. A failed attack hands it to the defender, so
   * the personal timeline matches that ownership flip back to this combat
   * instead of showing it as an unrelated "+1 tile claimed" row. Optional
   * because entries persisted before this field existed don't carry it.
   */
  originX?: number;
  originY?: number;
};

export type CombatManpowerLogGauge = {
  entryCount: number;
  oldestAt: number | undefined;
  newestAt: number | undefined;
  capHits: number;
};

export type CombatManpowerLog = {
  record: (loss: CombatManpowerLoss) => void;
  prune: (now: number) => void;
  entries: () => readonly CombatManpowerLoss[];
  gauge: () => CombatManpowerLogGauge;
  /**
   * Reseeds the log from persisted entries on boot (see
   * activity-log-persistence.ts). Only meaningful on an empty log -- it
   * replaces rather than merges, so a stray second call cannot duplicate
   * history -- and drops anything already outside the window.
   */
  restore: (entries: readonly CombatManpowerLoss[], now: number) => void;
};

export const createCombatManpowerLog = (options: { now?: () => number } = {}): CombatManpowerLog => {
  const now = options.now ?? (() => Date.now());
  let losses: CombatManpowerLoss[] = [];
  let capHits = 0;

  const prune = (at: number): void => {
    const cutoff = at - COMBAT_MANPOWER_WINDOW_MS;
    if (losses.length > 0 && losses[0]!.at >= cutoff) return;
    losses = losses.filter((loss) => loss.at >= cutoff);
  };

  const record = (loss: CombatManpowerLoss): void => {
    prune(now());
    losses.push(loss);
    if (losses.length > COMBAT_MANPOWER_LOG_MAX_ENTRIES) {
      capHits += 1;
      losses = losses.slice(losses.length - COMBAT_MANPOWER_LOG_MAX_ENTRIES);
    }
  };

  const restore = (entries: readonly CombatManpowerLoss[], at: number): void => {
    const cutoff = at - COMBAT_MANPOWER_WINDOW_MS;
    losses = entries
      .filter((loss) => loss.at >= cutoff)
      // Entries persisted before the pillagedGold/defenderGoldLoss/targetWasSettled
      // fields existed won't carry them on a rolling deploy restart -- default rather
      // than let a missing field become NaN downstream (no data migration needed since
      // these are always dropped again once they age out of the window).
      .map((loss) => ({
        ...loss,
        pillagedGold: loss.pillagedGold ?? 0,
        defenderGoldLoss: loss.defenderGoldLoss ?? 0,
        targetWasSettled: loss.targetWasSettled ?? false
      }))
      .sort((left, right) => left.at - right.at)
      .slice(-COMBAT_MANPOWER_LOG_MAX_ENTRIES);
  };

  return {
    record,
    prune,
    restore,
    entries: () => losses,
    gauge: (): CombatManpowerLogGauge => ({
      entryCount: losses.length,
      oldestAt: losses[0]?.at,
      newestAt: losses[losses.length - 1]?.at,
      capHits
    })
  };
};
