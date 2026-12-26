import { CREST_COSMETICS, PAID_CREST_PRODUCTS } from "./crest-cosmetics.js";
import { SET_COSMETICS, SET_PRODUCTS } from "./set-cosmetics.js";
import { WAYSTATION_LOOK_COSMETICS, WAYSTATION_LOOK_PRODUCTS } from "./waystation-cosmetics.js";

export { PAID_CREST_PRICE_USD_CENTS, PAID_CREST_PRODUCTS } from "./crest-cosmetics.js";
export { SET_PRODUCTS, VOID_LEGION_SET_PRICE_USD_CENTS } from "./set-cosmetics.js";
export {
  WAYSTATION_COSMETIC_DROP_CHANCE,
  WAYSTATION_COSMETIC_DROPS_PER_CONTEST,
  WAYSTATION_COSMETIC_PRICE_USD_CENTS,
  WAYSTATION_LOOK_PRODUCTS
} from "./waystation-cosmetics.js";

// Account cosmetics (docs/gdd.md §8, launch scope item 5).
//
// Hard rule: money never buys power. A cosmetic changes only how something
// looks. It must never change visibility, hit areas, or what a rival can read
// from the thing it decorates (owner, mode, strength). Renderers must keep
// those signals exactly as readable as the default look.
//
// A slot holds at most one selected cosmetic. No selection means the default
// look, which is what every account that owns nothing sees and shows.

// Colour scheme and beacon slots are added here when their cosmetics are
// built; nothing else in the plumbing is per slot. `crest` is the House
// emblem's charge (crest-cosmetics.ts). `buildings` is a set skin's look for
// the House's towns and forts (set-cosmetics.ts).
export const COSMETIC_SLOTS = ["musterFlag", "ancillaries", "crest", "buildings"] as const;
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number];

export type CosmeticDefinition = {
  /** Stable id: stored in the database and sent on the wire. Never rename. */
  readonly id: string;
  readonly slot: CosmeticSlot;
  /** Working title shown in Settings. The owner sets the final shop name. */
  readonly label: string;
  readonly description: string;
  /**
   * Owned by every account without a grant. A paid cosmetic leaves this off
   * and is owned only once AccountCosmeticsService.grant gives it.
   */
  readonly free?: boolean;
  /** Can turn up as a bonus when a player opens a waystation (waystation-cosmetics.ts). Also sold, on its own or in a set. */
  readonly waystationDrop?: boolean;
};

export const COSMETIC_CATALOG = [
  {
    id: "flag-high-noble",
    slot: "musterFlag",
    label: "High-noble standard",
    description: "A gilded muster standard: turning aureole and halo, golden wings, flowing House streamers, glowing gems, gold-thread damask."
  },
  {
    id: "ancillaries-lancet-guard",
    slot: "ancillaries",
    label: "Lancet guard",
    description: "House ancillaries in the long coat and hooded helm of a high-noble guard: black faceplate, white sight slit, slim lancet rifle."
  },
  ...WAYSTATION_LOOK_COSMETICS,
  ...CREST_COSMETICS,
  ...SET_COSMETICS
] as const satisfies readonly CosmeticDefinition[];

export type CosmeticId = (typeof COSMETIC_CATALOG)[number]["id"];
export type MusterFlagCosmeticId = Extract<(typeof COSMETIC_CATALOG)[number], { slot: "musterFlag" }>["id"];
export type AncillariesCosmeticId = Extract<(typeof COSMETIC_CATALOG)[number], { slot: "ancillaries" }>["id"];
export type CrestCosmeticId = Extract<(typeof COSMETIC_CATALOG)[number], { slot: "crest" }>["id"];
export type BuildingsCosmeticId = Extract<(typeof COSMETIC_CATALOG)[number], { slot: "buildings" }>["id"];

/** What a player shows to everyone. A missing slot means the default look. */
export type PlayerCosmeticSelection = {
  musterFlag?: MusterFlagCosmeticId;
  ancillaries?: AncillariesCosmeticId;
  crest?: CrestCosmeticId;
  buildings?: BuildingsCosmeticId;
};

const DEFINITION_BY_ID: ReadonlyMap<string, CosmeticDefinition> = new Map(COSMETIC_CATALOG.map((entry) => [entry.id, entry]));

export const isCosmeticSlot = (value: unknown): value is CosmeticSlot =>
  typeof value === "string" && (COSMETIC_SLOTS as readonly string[]).includes(value);

export const isCosmeticId = (value: unknown): value is CosmeticId => typeof value === "string" && DEFINITION_BY_ID.has(value);

export const cosmeticDefinition = (id: string): CosmeticDefinition | undefined => DEFINITION_BY_ID.get(id);

/** Cosmetics every account owns without a grant (`free: true`). */
export const FREE_COSMETIC_IDS: readonly CosmeticId[] = (COSMETIC_CATALOG as readonly CosmeticDefinition[])
  .filter((entry) => entry.free === true)
  .map((entry) => entry.id as CosmeticId);

export const isFreeCosmetic = (id: string): boolean => DEFINITION_BY_ID.get(id)?.free === true;

/** Cosmetics a waystation can drop, in catalogue order (every slot). */
export const WAYSTATION_DROP_COSMETIC_IDS: readonly CosmeticId[] = (COSMETIC_CATALOG as readonly CosmeticDefinition[])
  .filter((entry) => entry.waystationDrop === true)
  .map((entry) => entry.id as CosmeticId);

export const isWaystationDropCosmetic = (id: string): boolean => DEFINITION_BY_ID.get(id)?.waystationDrop === true;

/** What an account may show: what it was granted plus every free cosmetic. */
export const ownedWithFreeCosmetics = (granted: readonly CosmeticId[]): CosmeticId[] => [
  ...granted,
  ...FREE_COSMETIC_IDS.filter((id) => !granted.includes(id))
];

/** Crest ids in catalogue order, for pickers. */
export const CREST_COSMETIC_IDS: readonly CrestCosmeticId[] = CREST_COSMETICS.map((entry) => entry.id);

/** The free crests, in catalogue order: the ones AI and guest Houses are given. */
export const FREE_CREST_COSMETIC_IDS: readonly CrestCosmeticId[] = CREST_COSMETIC_IDS.filter((id) => isFreeCosmetic(id));

/** Crests sold in the shop: owned only once bought. */
export const PAID_CREST_COSMETIC_IDS: readonly CrestCosmeticId[] = CREST_COSMETIC_IDS.filter((id) => !isFreeCosmetic(id));

export const isCrestCosmeticId = (value: unknown): value is CrestCosmeticId =>
  typeof value === "string" && (CREST_COSMETIC_IDS as readonly string[]).includes(value);

export const cosmeticBelongsToSlot = (id: string, slot: CosmeticSlot): boolean => DEFINITION_BY_ID.get(id)?.slot === slot;

/**
 * Reads a selection from untrusted input (a wire message or a database row).
 * Unknown ids, ids in the wrong slot and unknown slots are dropped, so a
 * retired or mistyped cosmetic falls back to the default look.
 */
export const sanitizeCosmeticSelection = (value: unknown): PlayerCosmeticSelection => {
  const selection: PlayerCosmeticSelection = {};
  if (!value || typeof value !== "object") return selection;
  const record = value as Record<string, unknown>;
  for (const slot of COSMETIC_SLOTS) {
    const id = record[slot];
    if (typeof id === "string" && cosmeticBelongsToSlot(id, slot)) Object.assign(selection, { [slot]: id });
  }
  return selection;
};

export const isEmptyCosmeticSelection = (selection: PlayerCosmeticSelection): boolean =>
  COSMETIC_SLOTS.every((slot) => selection[slot] === undefined);

// What the shop sells. A product grants one or more cosmetics in one
// purchase; ownership is still stored per cosmetic, so the plumbing above
// never needs to know about products. Owner decisions, 2026-11-25: one
// product, "Claim the title of Count", USD 4.99, granting the High-noble
// standard and the Lancet guard together, and making the account a Count.
// Owner request, 2026-12-15: each paid House crest is sold on its own for
// USD 0.99 (PAID_CREST_PRODUCTS in crest-cosmetics.ts). Owner decision,
// 2026-12-21: each waystation cosmetic is also sold for USD 0.99
// (waystation-cosmetics.ts). Owner decision, 2026-12-23: set skins, sold
// only as a whole set (set-cosmetics.ts); Void Legion first, USD 7.99.
export type CosmeticProduct = {
  /** Stable id: sent by the payment provider's webhook. Never rename. */
  readonly id: string;
  /** Shop name. */
  readonly name: string;
  /** One-time price in US cents. Taxes and other currencies are the payment provider's. */
  readonly priceUsdCents: number;
  readonly grants: readonly CosmeticId[];
  /** The title an account holds while it owns everything this product grants. */
  readonly title?: AccountTitle;
  /** A set's fixed share of its price per piece, summing to `priceUsdCents`: an order pays only for the pieces it lacks. */
  readonly pieceSharesUsdCents?: Readonly<Partial<Record<CosmeticId, number>>>;
};

/** Titles an account can hold. Shown before the House name on the contest
 * roster and the public House profile; never in a match, never with power. */
export const ACCOUNT_TITLES = ["Count"] as const;
export type AccountTitle = (typeof ACCOUNT_TITLES)[number];

export const isAccountTitle = (value: unknown): value is AccountTitle =>
  typeof value === "string" && (ACCOUNT_TITLES as readonly string[]).includes(value);

export const COSMETIC_PRODUCTS = [
  {
    id: "title-count",
    name: "Claim the title of Count",
    priceUsdCents: 499,
    grants: ["flag-high-noble", "ancillaries-lancet-guard"],
    title: "Count"
  },
  ...SET_PRODUCTS,
  ...PAID_CREST_PRODUCTS,
  ...WAYSTATION_LOOK_PRODUCTS
] as const satisfies readonly CosmeticProduct[];

export type CosmeticProductId = (typeof COSMETIC_PRODUCTS)[number]["id"];

const PRODUCT_BY_ID: ReadonlyMap<string, CosmeticProduct> = new Map(COSMETIC_PRODUCTS.map((product) => [product.id, product]));

export const cosmeticProduct = (id: string): CosmeticProduct | undefined => PRODUCT_BY_ID.get(id);

/** The title an account holds: that of the first titled product whose every
 * cosmetic it owns. A revoked cosmetic (a refund) takes the title away. */
export const accountTitleFor = (owned: readonly string[]): AccountTitle | undefined => {
  const have = new Set(owned);
  const product = (COSMETIC_PRODUCTS as readonly CosmeticProduct[]).find(
    (entry) => entry.title !== undefined && entry.grants.every((id) => have.has(id))
  );
  return product?.title;
};

/**
 * What an order for `product` costs an account that owns `owned`, in US
 * cents, or undefined when it owns everything the product grants (nothing to
 * sell: ALREADY_OWNED). A set charges the shares of its missing pieces; any
 * other product its full price. The server decides with the gateway's list;
 * the shop page shows the same sum.
 */
export const cosmeticOrderAmountCents = (product: CosmeticProduct, owned: readonly string[]): number | undefined => {
  const have = new Set(owned);
  const missing = product.grants.filter((id) => !have.has(id));
  if (missing.length === 0) return undefined;
  const shares = product.pieceSharesUsdCents;
  // A share table that does not cover every piece is a catalogue mistake: charge the full price rather than too little.
  if (!shares || product.grants.some((id) => shares[id] === undefined)) return product.priceUsdCents;
  return missing.reduce((sum, id) => sum + (shares[id] ?? 0), 0);
};
