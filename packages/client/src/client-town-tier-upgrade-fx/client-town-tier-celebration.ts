// A town growing into a City (or beyond) is a milestone: on top of the map's growth transition and feed line,
// celebrate it with a big confetti burst and a fanfare (owner 2026-12-06: "more celebratory music and confetti").
// Settlement -> Town stays quiet. Silent while the game's sound is muted (playLocationTheme plays at volume 0).
import { playLocationTheme } from "../client-audio/client-audio.js";
import { triggerTechUnlockFx } from "../client-tech-unlock-fx/client-tech-unlock-fx.js";
import type { Tile } from "../client-types.js";

type Tier = NonNullable<NonNullable<Tile["town"]>["populationTier"]>;

const CELEBRATED: ReadonlySet<Tier> = new Set<Tier>(["CITY", "GREAT_CITY", "METROPOLIS"]);

/** The fanfare: the Great Project theme until a dedicated City fanfare exists. */
export const CITY_FANFARE_THEME = "wonder" as const;

/** More confetti than a Manifest unlock (24 pieces), falling longer. */
export const CITY_CONFETTI = { pieces: 72, fallMs: 1600 } as const;

export type TownTierCelebrationEffects = {
  confetti: (burst: typeof CITY_CONFETTI) => void;
  fanfare: () => void;
};

const DEFAULT_EFFECTS: TownTierCelebrationEffects = {
  confetti: (burst) => triggerTechUnlockFx(burst),
  fanfare: () => playLocationTheme(CITY_FANFARE_THEME)
};

/** Celebrates once for a batch of your towns' tier steps, if any reached City or beyond. */
export const celebrateTownTierUpgrades = (tiers: readonly Tier[], effects: TownTierCelebrationEffects = DEFAULT_EFFECTS): boolean => {
  if (!tiers.some((tier) => CELEBRATED.has(tier))) return false;
  effects.confetti(CITY_CONFETTI);
  effects.fanfare();
  return true;
};
