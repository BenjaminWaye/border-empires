// How the hosting service tells the main gateway to hand over, or take back,
// what a web-shop order bought (docs/hosted-sectors-plan.md, step 8e).
//
// The instruction is signed with the hosting service's ticket key, which the
// gateway knows only by its public half (HOSTED_GALAXY_CREDIT_PUBLIC_KEY), so
// the hosting service never holds the gateway's ADMIN_API_TOKEN. The buyer is
// named by sign-in uid: the gateway resolves it to its own player id.

/** The audience of a signed cosmetic instruction; a galaxy credit or membership ticket never passes for one. */
export const HOSTED_COSMETIC_GRANT_AUDIENCE = "cosmetic-grant";

/**
 * The main gateway's route for signed instructions. Never under /hosting/: on a
 * server that runs the hosting service, Caddy sends every /hosting/* request to
 * it (deploy/Caddyfile), so the hosting service would post to itself.
 */
export const HOSTED_COSMETIC_GRANT_PATH = "/cosmetic-grants";

export type CosmeticGrantInstruction = {
  action: "grant" | "revoke";
  accountUid: string;
  productId: string;
  /** The order id. A revoke takes back only what was granted under it. */
  grantRef: string;
};

const shortText = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 200;

export const parseCosmeticGrantInstruction = (value: unknown): CosmeticGrantInstruction | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (record.action !== "grant" && record.action !== "revoke") return undefined;
  if (!shortText(record.accountUid) || !shortText(record.productId) || !shortText(record.grantRef)) return undefined;
  return { action: record.action, accountUid: record.accountUid, productId: record.productId, grantRef: record.grantRef };
};

// Owner decision 2026-12-23: before taking payment the hosting service asks
// the gateway what the account already owns, however it got it (a waystation
// find, an earlier order, an admin grant). The question travels the same way
// as a grant: signed with the ticket key, the account named by uid, under its
// own audience so neither ever passes for the other. The answer is read-only.

/** The audience of a signed ownership question. */
export const HOSTED_COSMETIC_OWNERSHIP_AUDIENCE = "cosmetic-ownership";

/** The main gateway's route for signed ownership questions; never under /hosting/, like the grant route. */
export const HOSTED_COSMETIC_OWNERSHIP_PATH = "/cosmetic-ownership";

export type CosmeticOwnershipQuery = { accountUid: string };

export const parseCosmeticOwnershipQuery = (value: unknown): CosmeticOwnershipQuery | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  return shortText(record.accountUid) ? { accountUid: record.accountUid } : undefined;
};

/** The gateway's answer: the cosmetics granted to the account (free ones left out), or undefined if malformed. */
export const parseCosmeticOwnershipAnswer = (value: unknown): string[] | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (record.ok !== true || !Array.isArray(record.owned) || record.owned.length > 1_000) return undefined;
  return record.owned.every((id): id is string => typeof id === "string") ? [...record.owned] : undefined;
};
