import type { Grid } from "./hex.js";

export type Resource = "coins" | "plants" | "heat";
export type Meter = "temperature" | "oxygen" | "oceans";
export type Terrain = "land" | "ice" | "ocean";
export type Bonus = { readonly kind: Resource | "project"; readonly amount: number };
export type Piece = { readonly kind: "afc" | "city" | "forest" | "building"; readonly project?: string; /** Upgraded: a forest with wildlife, a city with towers, or a building with a second storey. */ readonly grown?: boolean };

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
  /** A levee: floods pass this hex by. */
  walled?: boolean;
  /** The day this hex was claimed, while nothing stands on it. */
  claimedOn?: number;
  /** The House whose reef grows here, planted or left by a sunken forest. */
  reef?: number;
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
  /** Off the price of buildings and lander upgrades. */
  readonly buildCoins?: number;
  readonly coastCoins?: number;
  readonly claimCoins?: number;
  readonly reach?: number;
  /** Changes how many forests and reefs it takes to seed a plant a day, and how many an arcology needs beside it. */
  readonly seeders?: number;
  readonly arcologyForests?: number;
  readonly reefPlants?: number;
  readonly reefCoins?: number;
  /** Extra projects offered each day. */
  readonly offer?: number;
  /** Empty claims never lapse. */
  readonly lasting?: number;
  /** Coins each time this House plants a forest or plays a life project, and plants each time it pours or founds a city. */
  readonly forestPays?: number;
  readonly lifePays?: number;
  readonly pourPlants?: number;
  readonly cityPlants?: number;
};

export type Production = Record<Resource, number>;

export type Guards = "land" | "lander";
export type House = {
  readonly id: number;
  readonly name: string;
  readonly traitId: string;
  readonly ai: boolean;
  readonly resources: Record<Resource, number>;
  readonly production: Production;
  rating: number;
  /** Points printed on played projects. */
  projectPoints: number;
  afc: number;
  offer: string[];
  hand: string[];
  modules: string[];
  /** Breakthroughs chosen so far, in order. */
  breakthroughs: string[];
  /** What each breakthrough would already have paid when it was chosen. Only what comes after counts. */
  headStart?: Record<string, number>;
  /** What this House will be remembered for, sealed on the last day. */
  legacy?: string;
  /** Chosen before the last day, in the open and for good. */
  pledged?: boolean;
  /** Every project played, for anyone who wants to see where a score came from. */
  played: { readonly id: string; readonly points: number }[];
  /** Today's small goal and what the House has done towards it. */
  charge: string;
  today: Today;
  /** Nobody can aim a scheme at this House again before this day. */
  alertUntil: number;
  /** Turns the next scheme against this House back on its sender. */
  guarded: boolean;
  /** What the watch stands over: grown land and ground, or the lander and its coins. Both if this is not set. */
  guards?: Guards | undefined;
  /** The day the watch was posted. */
  watchedOn?: number;
  /** The day the player last struck this House. */
  wronged?: number;
  /** The day its watch last caught somebody. It holds for the rest of that day and night, however many strike. */
  caughtOn: number;
  /** Coins this House was sent this morning for being behind. */
  relief: number;
  /** How often this House has ordered sabotage. */
  sabotages: number;
  /** Night watches posted so far; each makes the next cost more. */
  watches: number;
  /** Losses from rivals' strikes, taken off the next morning. */
  struck: { coins: number };
};

/** What a rival has decided at dawn to do to the player tonight, for all to see: strike at this hex, or else at their coins. */
export type Plot = { readonly house: number; readonly day: number; readonly hex?: number; /** The player struck them first. */ readonly grudge?: boolean; /** Paid off by the player. */ readonly settled?: boolean; /** Paid to strike at this House instead. */ readonly onto?: number };
/** Ground a rival is after today, which the player could take first or outbid them for. */
export type Intent = { readonly house: number; readonly day: number; readonly hex: number; readonly placement: Placement; readonly action: Action; readonly bid: number };
export type Today = { forests: number; claims: number; cities: number; steps: number; projects: number; grown: number; reefs: number; /** Times the offered projects were swapped today. */ redraws: number };
export type Score = { readonly rating: number; readonly forests: number; readonly cities: number; readonly projects: number; readonly milestones: number; readonly breakthroughs: number; readonly places: number; readonly legacy: number; readonly total: number };

export type Placement = "claim" | "forest" | "city" | "building" | "buyout";

export type Action =
  | { readonly type: "keep"; readonly project: string }
  | { readonly type: "claim" | "city" | "buyout"; readonly hex: number; readonly bid?: number }
  | { readonly type: "grow" | "wall"; readonly hex: number }
  | { readonly type: "forest"; readonly hex: number; readonly pay: "plants" | "coins"; readonly bid?: number }
  /** A last stand is a gamble against the leader on the last day. */
  | { readonly type: "redraw" | "stand" | "send" }
  | { readonly type: "guard"; readonly what?: Guards }
  /** Coins to a House that has announced a strike, so that it stays home tonight. */
  | { readonly type: "truce"; readonly target: number; /** The rival they are paid to strike at instead. */ readonly onto?: number }
  /** Free, and for good: a new way for this House's map to score. */
  | { readonly type: "adopt"; readonly breakthrough: string }
  | { readonly type: "legacy"; readonly legacy: string }
  | { readonly type: "fair"; readonly bid: number }
  | { readonly type: "sabotage"; readonly target: number }
  | { readonly type: "clear" | "raid"; readonly hex: number }
  | { readonly type: "reef"; readonly hex: number; readonly pay: "plants" | "coins" }
  | { readonly type: "shift"; readonly pay: "heat" | "plants" }
  | { readonly type: "warm"; readonly pay: "heat" | "coins" }
  | { readonly type: "pour"; readonly basin: number }
  | { readonly type: "play"; readonly project: string; readonly hex?: number; readonly basin?: number; readonly bid?: number; /** The House a scheme is aimed at; the leading rival if left out. */ readonly target?: number };

export type Cost = Partial<Record<Resource, number>>;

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
  | { readonly type: "stand"; readonly house: number; readonly target: number; readonly won: boolean }
  | { readonly type: "warmed" | "greened"; readonly house: number }
  | { readonly type: "poured"; readonly house: number; readonly basin: number }
  | { readonly type: "outbid"; readonly house: number; readonly winner: number; readonly hex: number; readonly placement: Placement; readonly bid: number; /** What this House had bid. */ readonly own: number }
  | { readonly type: "flooded"; readonly hex: number; readonly basin: number; readonly owner: number; readonly by: number; readonly lost: Piece | undefined; readonly refund: number }
  | { readonly type: "grown" | "walled" | "reefed"; readonly house: number; readonly hex: number }
  | { readonly type: "bought"; readonly house: number; readonly from: number; readonly hex: number; /** What stood there, and still does. */ readonly piece?: Piece }
  | { readonly type: "struck"; /** The player paid for this one. */ readonly hired?: boolean; readonly house: number; readonly target: number; readonly project: string; /** Taken tomorrow morning. */ readonly coins?: number; /** Taken at once, on the last day. */ readonly points?: number; /** Sent back by a House on watch. */ readonly turned?: boolean; /** Points for the first strike of the day at the leader. */ readonly bounty?: number }
  | { readonly type: "charge"; readonly house: number; readonly charge: string }
  | { readonly type: "gift"; readonly house: number; readonly what: "coins" | "plants"; readonly amount: number }
  | { readonly type: "raided"; /** The player paid for this one. */ readonly hired?: boolean; readonly house: number; readonly target: number; readonly hex: number; readonly kind: "forest" | "city" | "building"; /** Points it cost its House. */ readonly points: number; /** Nothing is left of it: only a claim. */ readonly burnt?: boolean; /** The House on watch lost nothing. */ readonly turned: boolean; /** Points for the first strike of the day at the leader. */ readonly bounty?: number }
  | { readonly type: "fair"; readonly house: number; readonly bid: number }
  | { readonly type: "great"; readonly project: string; readonly house: number; readonly bid: number; /** What the player bid, if they lost. */ readonly mine: number; /** The player came second. */ readonly second?: boolean }
  | { readonly type: "pledged"; readonly house: number; readonly legacy: string }
  | { readonly type: "lapsed"; readonly house: number; readonly hex: number }
  | { readonly type: "melted"; readonly hexes: readonly number[] }
  | { readonly type: "milestone"; readonly house: number; readonly milestone: string; /** Someone else was there first. */ readonly late?: boolean; readonly shared?: boolean }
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
  /** The great works of this planet, in the order their nights come. */
  readonly greats: readonly string[];
  /** The day somebody last claimed the bounty on the leader. */
  bountyOn?: number;
  /** The latest plots against the player. They are on only for the day they were made. */
  plots?: readonly Plot[] | undefined;
  intent?: Intent | undefined;
  /** The House making a last stand tonight. */
  stand?: number;
  /** Tonight's bids: for a great work, or on the last day for the World fair. */
  readonly fair: { bids: Record<number, number>; winner?: number };
  /** Orders that change the planet when the day ends. */
  pending: { warm: number[]; green: number[]; pours: { house: number; basin: number }[]; sealed: SealedOrder[] };
  readonly milestones: Record<string, number[]>;
  deck: string[];
  /** The planet is finished and this is everyone's last day. */
  lastDay: boolean;
  /** How this contest was set up. */
  readonly kind: { readonly daily: boolean; readonly gentle: boolean; readonly ruthless: boolean; readonly short: boolean; readonly quick?: boolean; /** A player's first contest: great works and pledges wait for the next one. */ readonly first?: boolean };
  readonly seed: number;
  /** The milestones up for grabs on this planet. */
  readonly prizes: readonly string[];
  /** Three breakthroughs for the first choice, then three for the second. */
  readonly breakthroughs: readonly string[];
  readonly legacies: readonly string[];
  /** Houses that reached a milestone after it was taken. */
  followers: Record<string, readonly number[]>;
  /** Every House's score this morning, and the morning before. */
  dawn: Score[];
  yesterday: Score[];
  /** What the latest contested orders were won with, newest first. */
  wonBids: number[];
  /** The meters as they stood the morning before. */
  metersBefore: Record<Meter, number>;
};
