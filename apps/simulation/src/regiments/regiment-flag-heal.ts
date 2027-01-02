// Worn regiments heal on their flag while it stands inside their House's own reach (owner 2026-12-28: "maybe regiments
// should recover on a flag as long as the flag is inside reach?"). Same price as at home and paid the same way
// (regiment-refill.ts), at REGIMENT_FLAG_REFILL_SHARE of the home rate. Every worn regiment on the flag heals at once
// while the pool can cover them all; a pool that can't is spent on the fullest first, so one of them gets fit.
// Nothing heals while the flag attacks, for a regiment defending in a battle under way, or outside reach.
// Each regiment's clock is kept in memory: a pause or a restart costs at most the step it was on, and a healing flag
// writes its tile only when a step is paid.
import type { DomainPlayer, DomainTileState } from "@border-empires/game-domain";
import { REGIMENT_FLAG_REFILL_SHARE, REGIMENT_SIZE, REGIMENT_TRAIN_MS, type FlagRegiment } from "@border-empires/shared";
import { REGIMENT_REFILL_STEP, refillRegiment } from "./regiment-refill.js";

const FLAG_REFILL_MS = REGIMENT_TRAIN_MS / REGIMENT_FLAG_REFILL_SHARE;

const counts = { paid: 0, no_manpower: 0, fighting: 0, out_of_reach: 0 };

export type FlagHealDeps = {
  readonly tiles: () => ReadonlyMap<string, DomainTileState>;
  readonly flagTileKeys: (playerId: string) => string[];
  readonly isInReach: (playerId: string, x: number, y: number) => boolean;
  readonly flagAttacking: (tileKey: string) => boolean;
  /** The House's regiments defending in battles still being fought. */
  readonly defendingRegiments: (playerId: string) => ReadonlySet<string>;
  readonly applyManpowerRegen: (player: DomainPlayer) => void;
  readonly writeFlag: (playerId: string, tileKey: string, tile: DomainTileState) => void;
};

/** The flag's worn regiments, the fullest first. */
const wornOnFlag = (regiments: readonly FlagRegiment[] | undefined): FlagRegiment[] =>
  (regiments ?? []).filter((r) => r.size < REGIMENT_SIZE).sort((a, b) => b.size - a.size);

export const createFlagHeal = (deps: FlagHealDeps) => {
  /** When each healing regiment last paid, per House; rebuilt every pass, so it holds only the ones healing now. */
  const clocks = new Map<string, Map<string, number>>();

  /** One pass over a House's flags; true when the pool paid. `reserve`: manpower the pool keeps. */
  return (player: DomainPlayer, nowMs: number, reserve: number): boolean => {
    const before = clocks.get(player.id);
    const running = new Map<string, number>();
    let paidAny = false;
    let defending: ReadonlySet<string> | undefined;
    for (const key of deps.flagTileKeys(player.id)) {
      const tile = deps.tiles().get(key);
      const muster = tile?.muster;
      if (!tile || !muster || muster.ownerId !== player.id) continue;
      const worn = wornOnFlag(muster.regiments);
      if (worn.length === 0) continue;
      if (!deps.isInReach(player.id, tile.x, tile.y)) {
        counts.out_of_reach += 1;
        continue;
      }
      if (deps.flagAttacking(key)) {
        counts.fighting += 1;
        continue;
      }
      deps.applyManpowerRegen(player);
      defending ??= deps.defendingRegiments(player.id);
      const spare = (): number => Math.max(0, player.manpower - reserve);
      const coversAll = spare() >= worn.reduce((sum, r) => sum + REGIMENT_SIZE - r.size, 0);
      const healed = new Map<string, number>();
      for (const regiment of worn) {
        if (defending.has(regiment.id)) {
          counts.fighting += 1;
          continue;
        }
        // A pool too dry for a step stops the clock, like a refill at home.
        if (spare() < Math.min(REGIMENT_REFILL_STEP, REGIMENT_SIZE - regiment.size)) {
          counts.no_manpower += 1;
          break;
        }
        const clock = { size: regiment.size, refilledAt: before?.get(regiment.id) };
        const paid = refillRegiment(player, clock, nowMs, reserve, FLAG_REFILL_MS);
        if (clock.refilledAt !== undefined) running.set(regiment.id, clock.refilledAt);
        if (paid > 0) healed.set(regiment.id, clock.size);
        if (!coversAll) break;
      }
      if (healed.size === 0) continue;
      counts.paid += healed.size;
      paidAny = true;
      let gained = 0;
      const regiments = (muster.regiments ?? []).map((r) => {
        const size = healed.get(r.id);
        if (size === undefined) return r;
        gained += size - r.size;
        const { resting, ...rest } = r;
        return { ...rest, size, ...(resting && size < REGIMENT_SIZE ? { resting } : {}) };
      });
      deps.writeFlag(player.id, key, { ...tile, muster: { ...muster, amount: Math.round((muster.amount + gained) * 10) / 10, regiments, updatedAt: nowMs } });
    }
    if (running.size > 0) clocks.set(player.id, running);
    else clocks.delete(player.id);
    return paidAny;
  };
};

export const renderFlagHealPrometheusLines = (): string[] => [
  "# TYPE sim_regiment_flag_heal_total counter",
  ...Object.entries(counts).map(([outcome, count]) => `sim_regiment_flag_heal_total{outcome="${outcome}"} ${count}`)
];
