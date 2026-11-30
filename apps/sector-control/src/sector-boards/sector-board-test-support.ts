// Shared by the board cache and listing tests and the listing load test:
// open sector rows and a fake fetch that answers each sector's board.
import type { SectorRecord } from "../hosting-store/hosting-store.js";

/** `visibility: undefined` makes a private sector. */
export const openSectorRecord = (sectorId: string, overrides: Partial<Omit<SectorRecord, "visibility">> & { visibility?: "open" | undefined } = {}): SectorRecord => {
  const { visibility, ...rest } = { visibility: "open" as const, ...overrides };
  return { ...base(sectorId), ...rest, ...(visibility ? { visibility } : {}) };
};

const base = (sectorId: string): SectorRecord => ({
  sectorId,
  hostUid: `host-${sectorId}`,
  options: { mapStyle: "continents", mapSize: "standard" },
  state: "open",
  amountCents: 2000,
  currency: "usd",
  hostname: `${sectorId}.sectors.invalid`,
  createdAt: 1_000,
  updatedAt: 1_000,
  openedAt: 2_000,
  createAttempts: 0
});

export type BoardBody = Record<string, unknown>;

export const boardBody = (overrides: BoardBody = {}): BoardBody => ({
  ok: true,
  status: "active",
  houses: 3,
  maxHouses: 50,
  full: false,
  noLandingSite: false,
  aiHouses: 20,
  seasonId: "season-1",
  startedAt: 5_000,
  leaderTiles: 120,
  standings: [{ rank: 1, name: "House Vael", score: 900 }],
  ...overrides
});

/** Answers `https://<hostname>/sector/board` from `boards` (by hostname), after `delayMs`; anything else is a 404. */
export const fakeBoardFetch = (boards: Map<string, BoardBody | string>, delayMs = 0): { fetchImpl: typeof fetch; calls: string[] } => {
  const calls: string[] = [];
  const fetchImpl = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
    const body = boards.get(url.hostname);
    if (body === undefined || url.pathname !== "/sector/board") return new Response("not found", { status: 404 });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  return { fetchImpl, calls };
};
