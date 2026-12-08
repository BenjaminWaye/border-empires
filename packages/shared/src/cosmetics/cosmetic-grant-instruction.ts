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
