// Galaxy credit for an open hosted sector (docs/sector-map-plan.md §8; owner
// decision 2026-11-30): when its contest is crowned, the winner gets a Planet
// and the other Houses their Outposts and Stipends, exactly as in the public
// sector. The sector's own server knows who won; the main gateway keeps the
// galaxy. The hosting service carries the crowning between them, signed with
// the key it already signs membership tickets with.
//
// Accounts are named by their sign-in uid (`authUid`): player ids belong to
// one server and mean nothing on another.

/** The audience of a signed crowning; a membership ticket names a sector instead, so neither passes for the other. */
export const HOSTED_GALAXY_CREDIT_AUDIENCE = "galaxy-credit";

/**
 * The `error` a hosted sector's GET /admin/hosted/crowning answers (404) before
 * its contest is crowned. Only this body means "not crowned yet": a bare 404
 * comes from a server without the route, which is a failure.
 */
export const HOSTED_CROWNING_NOT_CROWNED = "not_crowned";

/** The galaxy's season id for a hosted sector's contest: one contest per sector, and never a public season's id. */
export const hostedGalaxySeasonId = (sectorId: string): string => `hosted-${sectorId}`;
export const isHostedGalaxySeasonId = (seasonId: string): boolean => seasonId.startsWith("hosted-");

const VICTORY_PATHS = ["TOWN_CONTROL", "ECONOMIC_HEGEMONY", "RESOURCE_MONOPOLY", "MARITIME_SUPREMACY", "DIPLOMATIC_DOMINANCE"] as const;
const SPECIALIZATIONS = ["INDUSTRIAL", "TRADE", "EXTRACTION", "LOGISTICS", "CAPITAL"] as const;

export type HostedGalaxyCrowningWinner = {
  /** Absent for an AI House (its playerId says so) or a House with no account. */
  authUid?: string;
  playerId: string;
  playerName: string;
  objectiveId: (typeof VICTORY_PATHS)[number];
  objectiveName: string;
};

export type HostedGalaxyCrowningTier = {
  authUid?: string;
  playerId: string;
  playerName: string;
  tier: "OUTPOST" | "STIPEND";
  specialization?: (typeof SPECIALIZATIONS)[number];
  influence?: number;
};

export type HostedGalaxyCrowning = {
  sectorId: string;
  /** The sector server's own season id, kept for tracing. */
  seasonId: string;
  crownedAt: number;
  endedAt: number;
  winner: HostedGalaxyCrowningWinner;
  galaxyTiers: HostedGalaxyCrowningTier[];
};

const SECTOR_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** Enough for any real contest (50 Houses), small enough that a bad sender cannot grow the galaxy store much. */
const MAX_TIERS = 200;
const MAX_TEXT = 200;

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_TEXT;
const time = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const optionalUid = (value: unknown): { authUid?: string } | undefined =>
  value === undefined ? {} : text(value) ? { authUid: value } : undefined;

const parseWinner = (value: unknown): HostedGalaxyCrowningWinner | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const r = value as Record<string, unknown>;
  const uid = optionalUid(r.authUid);
  if (!uid || !text(r.playerId) || !text(r.playerName) || !text(r.objectiveName)) return undefined;
  if (!(VICTORY_PATHS as readonly unknown[]).includes(r.objectiveId)) return undefined;
  return { ...uid, playerId: r.playerId, playerName: r.playerName, objectiveId: r.objectiveId as HostedGalaxyCrowningWinner["objectiveId"], objectiveName: r.objectiveName };
};

const parseTier = (value: unknown): HostedGalaxyCrowningTier | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const r = value as Record<string, unknown>;
  const uid = optionalUid(r.authUid);
  if (!uid || !text(r.playerId) || !text(r.playerName) || (r.tier !== "OUTPOST" && r.tier !== "STIPEND")) return undefined;
  if (r.specialization !== undefined && !(SPECIALIZATIONS as readonly unknown[]).includes(r.specialization)) return undefined;
  if (r.influence !== undefined && !(typeof r.influence === "number" && Number.isFinite(r.influence) && r.influence >= 0)) return undefined;
  return {
    ...uid, playerId: r.playerId, playerName: r.playerName, tier: r.tier,
    ...(r.specialization !== undefined ? { specialization: r.specialization as NonNullable<HostedGalaxyCrowningTier["specialization"]> } : {}),
    ...(r.influence !== undefined ? { influence: r.influence as number } : {})
  };
};

/** Undefined unless every part is well formed; nothing half-read is ever credited. */
export const parseHostedGalaxyCrowning = (value: unknown): HostedGalaxyCrowning | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const r = value as Record<string, unknown>;
  if (typeof r.sectorId !== "string" || !SECTOR_ID.test(r.sectorId) || !text(r.seasonId) || !time(r.crownedAt) || !time(r.endedAt)) return undefined;
  const winner = parseWinner(r.winner);
  if (!winner || !Array.isArray(r.galaxyTiers) || r.galaxyTiers.length > MAX_TIERS) return undefined;
  const galaxyTiers = r.galaxyTiers.map(parseTier);
  if (galaxyTiers.some((tier) => tier === undefined)) return undefined;
  return { sectorId: r.sectorId, seasonId: r.seasonId, crownedAt: r.crownedAt, endedAt: r.endedAt, winner, galaxyTiers: galaxyTiers as HostedGalaxyCrowningTier[] };
};
