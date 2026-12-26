// Checks a token the hosting service signed with its ticket key, against the
// public half (HOSTED_GALAXY_CREDIT_PUBLIC_KEY): the shared step of the signed
// cosmetic grant (hosted-cosmetic-grant-route.ts) and the signed ownership
// question (hosted-cosmetic-ownership-route.ts). Each names its own audience,
// so a token made for one is refused by the other.
import { HOSTED_SECTOR_TICKET_ALGORITHM, HOSTED_SECTOR_TICKET_ISSUER } from "@border-empires/shared";
import { importSPKI, jwtVerify, type JWTPayload } from "jose";

const CLOCK_TOLERANCE_SECONDS = 30;

export type HostedSignedTokenVerifier = (token: unknown) => Promise<JWTPayload | undefined>;

/** The key is base64 of the SPKI DER, as HOSTED_GALAXY_CREDIT_PUBLIC_KEY holds it. */
export const createHostedSignedTokenVerifier = (
  publicKeyBase64: string,
  options: { audience: string; maxAgeSeconds: number; now?: () => number }
): HostedSignedTokenVerifier => {
  const key = importSPKI(`-----BEGIN PUBLIC KEY-----\n${publicKeyBase64.replace(/\s+/g, "")}\n-----END PUBLIC KEY-----`, HOSTED_SECTOR_TICKET_ALGORITHM);
  key.catch(() => undefined);
  return async (token) => {
    if (typeof token !== "string" || token.length > 8_000) return undefined;
    try {
      const { payload } = await jwtVerify(token, await key, {
        algorithms: [HOSTED_SECTOR_TICKET_ALGORITHM],
        issuer: HOSTED_SECTOR_TICKET_ISSUER,
        audience: options.audience,
        requiredClaims: ["exp", "iat"],
        maxTokenAge: options.maxAgeSeconds,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
        ...(options.now ? { currentDate: new Date(options.now()) } : {})
      });
      return payload;
    } catch {
      return undefined;
    }
  };
};
