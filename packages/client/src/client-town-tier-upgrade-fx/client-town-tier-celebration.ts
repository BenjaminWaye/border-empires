// A town growing into a City (or beyond) is a milestone: on top of the map's growth transition and feed line,
// celebrate it with a big confetti burst and a fanfare (owner 2026-12-06: "more celebratory music and confetti").
// Timed to the map's transformation: the fanfare starts as the old town sinks, and the confetti bursts when the last
// new building stands (TOWN_GROWTH_TRANSITION_MS). Settlement -> Town stays quiet. The fanfare plays on its own audio
// element over the music (playCityFanfare) and is silent while the game's sound is muted; the confetti is skipped for
// players who asked for reduced motion.
import { playCityFanfare } from "../client-audio/client-audio.js";
import { prefersReducedMotion } from "../client-charge-reward/client-charge-reward-fx.js";
import { CONFETTI_PIECE_COUNT, triggerTechUnlockFx, type ConfettiBurst } from "../client-tech-unlock-fx/client-tech-unlock-fx.js";
import { TOWN_GROWTH_TRANSITION_MS, type TownPopulationTier } from "./client-town-tier-upgrade-fx.js";

const CELEBRATED: ReadonlySet<TownPopulationTier> = new Set<TownPopulationTier>(["CITY", "GREAT_CITY", "METROPOLIS"]);

/** Three times a Manifest unlock's burst, falling longer. */
export const CITY_CONFETTI: ConfettiBurst = { pieces: CONFETTI_PIECE_COUNT * 3, fallMs: 1600 };

/** Towns reaching City in back-to-back updates (one batch boundary apart) celebrate once. */
export const CITY_CELEBRATION_COOLDOWN_MS = 8_000;

export type TownTierCelebrationEffects = {
  confetti: (burst: ConfettiBurst) => void;
  fanfare: () => void;
  reducedMotion: () => boolean;
  nowMs: () => number;
  /** Runs `run` after `delayMs`; the confetti waits for the new buildings to finish rising. */
  later: (run: () => void, delayMs: number) => void;
};

/** The confetti lands as the transformation finishes. */
export const CITY_CONFETTI_DELAY_MS = TOWN_GROWTH_TRANSITION_MS;

const DEFAULT_EFFECTS: TownTierCelebrationEffects = {
  confetti: (burst) => triggerTechUnlockFx(burst),
  fanfare: playCityFanfare,
  reducedMotion: prefersReducedMotion,
  nowMs: () => Date.now(),
  later: (run, delayMs) => {
    globalThis.setTimeout(run, delayMs);
  }
};

let lastCelebratedAt = Number.NEGATIVE_INFINITY;

/** Test hook: forget the last celebration. */
export const resetTownTierCelebrationCooldown = (): void => {
  lastCelebratedAt = Number.NEGATIVE_INFINITY;
};

/** Celebrates a batch of your towns' tier steps once, if any reached City or beyond and none was celebrated just now. */
export const celebrateTownTierUpgrades = (tiers: readonly TownPopulationTier[], effects: TownTierCelebrationEffects = DEFAULT_EFFECTS): boolean => {
  if (!tiers.some((tier) => CELEBRATED.has(tier))) return false;
  const now = effects.nowMs();
  if (now - lastCelebratedAt < CITY_CELEBRATION_COOLDOWN_MS) return false;
  lastCelebratedAt = now;
  effects.fanfare();
  if (!effects.reducedMotion()) effects.later(() => effects.confetti(CITY_CONFETTI), CITY_CONFETTI_DELAY_MS);
  return true;
};
