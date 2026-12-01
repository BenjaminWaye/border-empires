// Short of coin for something (a Manifest, a build): a terse pointer to the Manufactory, which pays
// +MANUFACTORY_INSTANT_GOLD_BONUS Coin each when built (owner 2026-11-30). Same source as the tracker's Next
// step "Build a Manufactory" (client-hud-v2-next-step.ts, client-hud-v2-next-step-sources.ts): a garrisoned
// town of yours with an open plot, the Manufactory researched and a free FOOD slot. On top of that, the
// manpower it costs (150 before modifiers): a build short of manpower is greyed ("Need 150 manpower"), so the
// pointer stays away then. Tapping it goes to the map and opens that town's menu, whose Build list has it.
// The source is refreshed with the tracker's cached tile scan (client-hud-v2.ts renderTracker); gold and
// manpower are read live.

import { MANUFACTORY_INSTANT_GOLD_BONUS } from "@border-empires/game-domain";
import { structureCostDefinition } from "@border-empires/shared";
import type { ClientState } from "../client-state/client-state.js";
import { structureManpowerCostForState } from "../client-structure-manpower-cost/client-structure-manpower-cost.js";
import type { NextStepSources } from "./client-hud-v2-next-step-sources.js";

type Point = { x: number; y: number };

export type ManufactoryPointerSource = {
  town: Point;
  manpowerCost: number;
  levels: () => { gold: number; manpower: number };
};

export const MANUFACTORY_POINTER_LABEL = `Manufactory +${MANUFACTORY_INSTANT_GOLD_BONUS} each`;

let source: ManufactoryPointerSource | undefined;

export const setManufactoryPointerSource = (next: ManufactoryPointerSource | undefined): void => {
  source = next;
};

/** The pointer's source from the tracker's scan; undefined while no town can take a Manufactory. */
export const manufactoryPointerSourceForState = (state: ClientState, sources: Pick<NextStepSources, "manufactoryTown">): ManufactoryPointerSource | undefined => {
  const town = sources.manufactoryTown;
  if (!town) return undefined;
  return {
    town: { x: town.x, y: town.y },
    manpowerCost: structureManpowerCostForState(state, "MANUFACTORY", structureCostDefinition("MANUFACTORY").manpowerCost ?? 0),
    levels: () => ({ gold: state.gold, manpower: state.manpower })
  };
};

/** The town to build one on, when the player can build one now; undefined otherwise. */
export const manufactoryPointer = (): Point | undefined =>
  source && source.levels().manpower >= source.manpowerCost ? source.town : undefined;

const NEED_COIN = /^Need ([\d,]+) coin\.?$/i;

/** "Short 30 · Manufactory +10 each" under a build greyed with "Need 40 coin"; undefined for any other reason or when none can go up. */
export const buildCoinShortPointerText = (disabledReason: string | undefined): string | undefined => {
  const need = disabledReason ? NEED_COIN.exec(disabledReason.trim()) : null;
  if (!need || !source || !manufactoryPointer()) return undefined;
  const short = Math.ceil(Number(need[1]!.replace(/,/g, "")) - source.levels().gold);
  return short > 0 ? `Short ${short.toLocaleString("en-US")} · ${MANUFACTORY_POINTER_LABEL}` : undefined;
};

/** The attributes that make a pointer act on tap (manufactoryPointerClick). */
export const manufactoryPointerAttrs = (at: Point): string => ` data-hud-v2-manufactory-x="${at.x}" data-hud-v2-manufactory-y="${at.y}"`;

/** A pointer's tap: `go` to its town. True when `target` was one. */
export const manufactoryPointerClick = (target: Element, go: (x: number, y: number) => void): boolean => {
  const el = target.closest<HTMLElement>("[data-hud-v2-manufactory-x]");
  if (!el) return false;
  const x = Number(el.dataset.hudV2ManufactoryX);
  const y = Number(el.dataset.hudV2ManufactoryY);
  if (Number.isFinite(x) && Number.isFinite(y)) go(x, y);
  return true;
};
