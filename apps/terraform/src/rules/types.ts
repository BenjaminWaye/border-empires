import type { Grid } from "./hex.js";

export type Resource = "coins" | "plants" | "heat";
export type Meter = "temperature" | "oxygen" | "oceans";
export type Terrain = "land" | "ice" | "ocean";
export type Bonus = { readonly kind: Resource | "project"; readonly amount: number };
export type Piece = { readonly kind: "afc" | "city" | "forest" | "building"; readonly project?: string };

export type Hex = {
  terrain: Terrain;
  /** Index into `basins`, or -1 on ground that can never flood. */
  readonly basin: number;
  readonly height: number;
  owner: number;
  piece: Piece | undefined;
  bonus: Bonus | undefined;
  /** What the owner paid here in coins; half comes back if it floods. */
  paid: number;
};

export type Basin = { readonly name: string; readonly hexes: readonly number[]; filled: number };

/** Standing advantages, from a House's trait or a docked AFC module. */
export type Perks = {
  readonly forestPlants?: number;
  readonly forestCoins?: number;
  readonly pourCoins?: number;
  readonly warmHeat?: number;
  readonly warmCoins?: number;
  readonly cityCoins?: number;
  readonly projectCoins?: number;
  readonly manpower?: number;
  readonly coastCoins?: number;
  readonly claimManpower?: number;
  readonly reach?: number;
};

export type Production = Record<Resource, number>;

export type House = {
  readonly id: number;
  readonly name: string;
  readonly traitId: string;
  readonly ai: boolean;
  readonly resources: Record<Resource, number>;
  readonly production: Production;
  manpower: number;
  rating: number;
  /** Points printed on played projects. */
  projectPoints: number;
  afc: number;
  offer: string[];
  hand: string[];
  modules: string[];
};

export type Placement = "claim" | "forest" | "city" | "building";

export type Action =
  | { readonly type: "keep"; readonly project: string }
  | { readonly type: "claim" | "city"; readonly hex: number; readonly bid?: number }
  | { readonly type: "forest"; readonly hex: number; readonly pay: "plants" | "coins"; readonly bid?: number }
  | { readonly type: "warm"; readonly pay: "heat" | "coins" }
  | { readonly type: "pour"; readonly basin: number }
  | { readonly type: "play"; readonly project: string; readonly hex?: number; readonly basin?: number; readonly bid?: number };

export type Cost = { readonly manpower: number } & Partial<Record<Resource, number>>;

/** A placement on ground two Houses can reach: held until the day ends, then the best bid wins. */
export type SealedOrder = {
  readonly house: number;
  readonly hex: number;
  readonly placement: Placement;
  readonly project?: string;
  readonly cost: Cost;
  readonly bid: number;
};

export type GameEvent =
  | { readonly type: "placed"; readonly house: number; readonly hex: number; readonly placement: Placement; readonly project?: string }
  | { readonly type: "played"; readonly house: number; readonly project: string }
  | { readonly type: "warmed" | "greened"; readonly house: number }
  | { readonly type: "poured"; readonly house: number; readonly basin: number }
  | { readonly type: "outbid"; readonly house: number; readonly winner: number; readonly hex: number; readonly bid: number }
  | { readonly type: "flooded"; readonly hex: number; readonly basin: number; readonly owner: number; readonly by: number; readonly lost: Piece | undefined; readonly refund: number }
  | { readonly type: "melted"; readonly hexes: readonly number[] }
  | { readonly type: "milestone"; readonly house: number; readonly milestone: string }
  | { readonly type: "ended"; readonly reason: "habitable" | "time" };

export type Game = {
  readonly grid: Grid;
  rng: number;
  day: number;
  phase: "landing" | "day" | "over";
  readonly hexes: Hex[];
  readonly basins: Basin[];
  readonly houses: House[];
  readonly meters: Record<Meter, number>;
  readonly goals: Record<Meter, number>;
  /** Orders that change the planet when the day ends. */
  pending: { warm: number[]; green: number[]; pours: { house: number; basin: number }[]; sealed: SealedOrder[] };
  readonly milestones: Record<string, number[]>;
  deck: string[];
};
