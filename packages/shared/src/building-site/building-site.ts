// Where a building stands decides how much it gives (owner rule 2026-12-31): any building may go on any plot, but
// some give more on the right ground, and more again beside their own kind.
//
// This is the only place the rule is written: the simulation's coin, FOOD and arms, the server's choice of plot, and the
// figures the client hovers over each plot all call it. The ground is the generated one, so mountains raised or
// levelled in play change nothing.
import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { wrapX, wrapY } from "../math/math.js";
import { isHillsTileAt } from "../hills-terrain/hills-terrain.js";
import { isCoastalLandAt, landBiomeAt, terrainAt } from "../worldgen/worldgen.js";

/** `ore`: hills, desert, beside a mountain or by an ore deposit. `rock`: hills or beside a mountain. `shore`: beside water. `green`: grassland and forest. */
export type SiteGround = "ore" | "rock" | "shore" | "green";

const GROUND_BY_TYPE: Readonly<Record<string, SiteGround>> = {
  MANUFACTORY: "ore",
  TITANIUM_WEAPONS_FACTORY: "rock",
  UMBRITE_WEAPONS_FACTORY: "rock",
  TRADE_NEXUS: "shore",
  FARM_PLOT: "green",
  HYDROGARDEN_PLOT: "green"
};

/** Both kinds are one arsenal: each lifts the other beside it. */
const WEAPONS_FACTORIES: readonly string[] = ["TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY"];

/** The buildings a site is better for next to: a Trade Nexus trades what the Manufactories beside it make. */
const NEIGHBOURS_BY_TYPE: Readonly<Record<string, readonly string[]>> = {
  MANUFACTORY: ["MANUFACTORY"],
  TITANIUM_WEAPONS_FACTORY: WEAPONS_FACTORIES,
  UMBRITE_WEAPONS_FACTORY: WEAPONS_FACTORIES,
  TRADE_NEXUS: ["MANUFACTORY"],
  FARM_PLOT: ["FARM_PLOT", "HYDROGARDEN_PLOT"],
  HYDROGARDEN_PLOT: ["FARM_PLOT", "HYDROGARDEN_PLOT"]
};

/** Share of its own output a Manufactory, Weapons Factory or Farm Plot adds on the right ground. */
export const SITE_GROUND_BONUS = 0.5;
/** The same for each neighbour of its kind, up to SITE_MAX_NEIGHBOURS. */
export const SITE_NEIGHBOUR_BONUS = 0.25;
export const SITE_MAX_NEIGHBOURS = 2;
/** For each Weapons Factory beside another, however many (owner rule 2026-12-31; it replaced the same share for every other one in the town). */
export const WEAPONS_FACTORY_NEIGHBOUR_BONUS = 0.15;
/** A Trade Nexus has no coin of its own to scale, so its site pays coin a day. */
export const TRADE_NEXUS_SHORE_COIN_PER_DAY = 3;
export const TRADE_NEXUS_NEIGHBOUR_COIN_PER_DAY = 1;

const ORE_RESOURCES: ReadonlySet<string> = new Set(["TITANIUM", "UMBRITE", "GEMS"]);

export type BuildingSite = { readonly x: number; readonly y: number; readonly type: string };
export type SiteResourceAt = (x: number, y: number) => string | undefined;

const RING: ReadonlyArray<readonly [number, number]> = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** The ground this building likes, or undefined when it gives the same everywhere. */
export const siteGroundFor = (type: string): SiteGround | undefined => GROUND_BY_TYPE[type];

export const groundSuits = (ground: SiteGround, x: number, y: number, resourceAt: SiteResourceAt): boolean => {
  if (ground === "shore") return isCoastalLandAt(x, y);
  const biome = landBiomeAt(x, y);
  if (ground === "green") return biome === "GRASS";
  if (ground === "rock") return isHillsTileAt(x, y) || RING.some(([dx, dy]) => terrainAt(wrapX(x + dx, WORLD_WIDTH), wrapY(y + dy, WORLD_HEIGHT)) === "MOUNTAIN");
  if (biome === "SAND" || isHillsTileAt(x, y) || ORE_RESOURCES.has(resourceAt(x, y) ?? "")) return true;
  return RING.some(([dx, dy]) => {
    const nx = wrapX(x + dx, WORLD_WIDTH);
    const ny = wrapY(y + dy, WORLD_HEIGHT);
    return terrainAt(nx, ny) === "MOUNTAIN" || ORE_RESOURCES.has(resourceAt(nx, ny) ?? "");
  });
};

const touches = (a: BuildingSite, b: BuildingSite): boolean => {
  const dx = Math.abs(a.x - b.x) % WORLD_WIDTH;
  const dy = Math.abs(a.y - b.y) % WORLD_HEIGHT;
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy)) === 1;
};

const neighbourCount = (site: BuildingSite, sites: readonly BuildingSite[], most = SITE_MAX_NEIGHBOURS): number => {
  const kinds = NEIGHBOURS_BY_TYPE[site.type] ?? [];
  let count = 0;
  for (const other of sites) {
    if (kinds.includes(other.type) && touches(site, other)) count += 1;
    if (count === most) break;
  }
  return count;
};

/** How many plain copies this one is worth: 1 on poor ground alone. */
export const siteStrength = (site: BuildingSite, sites: readonly BuildingSite[], resourceAt: SiteResourceAt): number => {
  const ground = siteGroundFor(site.type);
  if (!ground) return 1;
  return 1 + (groundSuits(ground, site.x, site.y, resourceAt) ? SITE_GROUND_BONUS : 0) + (ground === "rock"
    ? WEAPONS_FACTORY_NEIGHBOUR_BONUS * neighbourCount(site, sites, RING.length)
    : SITE_NEIGHBOUR_BONUS * neighbourCount(site, sites));
};

const nexusCoinPerDay = (site: BuildingSite, sites: readonly BuildingSite[], resourceAt: SiteResourceAt): number =>
  (groundSuits("shore", site.x, site.y, resourceAt) ? TRADE_NEXUS_SHORE_COIN_PER_DAY : 0) +
  TRADE_NEXUS_NEIGHBOUR_COIN_PER_DAY * neighbourCount(site, sites);

export type TownSiteTotals = {
  manufactories: number;
  /** What the town's Manufactories are worth together, in plain copies: stands in for the count in the coin sum. */
  manufactoryStrength: number;
  hasTradeNexus: boolean;
  /** Coin a day the Trade Nexus earns from where it stands. */
  tradeNexusCoinPerDay: number;
};

/** One town's coin buildings. `sites`: its working buildings on its own plots. */
export const townSiteTotals = (sites: readonly BuildingSite[], resourceAt: SiteResourceAt): TownSiteTotals => {
  const totals: TownSiteTotals = { manufactories: 0, manufactoryStrength: 0, hasTradeNexus: false, tradeNexusCoinPerDay: 0 };
  for (const site of sites) {
    if (site.type === "MANUFACTORY") {
      totals.manufactories += 1;
      totals.manufactoryStrength += siteStrength(site, sites, resourceAt);
    } else if (site.type === "TRADE_NEXUS") {
      totals.hasTradeNexus = true;
      totals.tradeNexusCoinPerDay += nexusCoinPerDay(site, sites, resourceAt);
    }
  }
  return totals;
};

export type ArsenalTotals = { titanium: number; umbrite: number };

/** One town's Weapons Factories in plain copies, which is what their attack and defense are multiplied by. */
export const townArsenalTotals = (sites: readonly BuildingSite[], resourceAt: SiteResourceAt): ArsenalTotals => {
  const totals: ArsenalTotals = { titanium: 0, umbrite: 0 };
  for (const site of sites) {
    if (!WEAPONS_FACTORIES.includes(site.type)) continue;
    totals[site.type === "TITANIUM_WEAPONS_FACTORY" ? "titanium" : "umbrite"] += siteStrength(site, sites, resourceAt);
  }
  return totals;
};

const isFarmSite = (site: BuildingSite): boolean => siteGroundFor(site.type) === "green";

/** Extra FOOD these Farm Plots earn from where they stand, in part slots; a House's whole slots are the sum rounded down. */
export const farmSiteBonus = (sites: readonly BuildingSite[], resourceAt: SiteResourceAt): number =>
  sites.reduce((sum, site) => sum + (isFarmSite(site) ? siteStrength(site, sites, resourceAt) - 1 : 0), 0);

/** How good `site` is for its type beside `sites`, its lift to its neighbours included. Only for comparing plots. */
export const siteScore = (site: BuildingSite, sites: readonly BuildingSite[], resourceAt: SiteResourceAt): number => {
  if (!siteGroundFor(site.type)) return 0;
  const after = [...sites, site];
  const worth = (all: readonly BuildingSite[]): number => {
    const totals = townSiteTotals(all, resourceAt);
    const arsenal = townArsenalTotals(all, resourceAt);
    return totals.manufactoryStrength + totals.tradeNexusCoinPerDay + farmSiteBonus(all, resourceAt) + arsenal.titanium + arsenal.umbrite;
  };
  return worth(after) - worth(sites);
};

/** The best of `plots` for `type`: the first one when none stands out or the building gives the same everywhere. */
export const bestSitePlot = <T extends { x: number; y: number }>(type: string, plots: readonly T[], sites: readonly BuildingSite[], resourceAt: SiteResourceAt): T | undefined => {
  if (!siteGroundFor(type) || plots.length < 2) return plots[0];
  let best = plots[0];
  let bestScore = -Infinity;
  for (const plot of plots) {
    const score = siteScore({ x: plot.x, y: plot.y, type }, sites, resourceAt);
    if (score > bestScore + 1e-9) {
      best = plot;
      bestScore = score;
    }
  }
  return best;
};
