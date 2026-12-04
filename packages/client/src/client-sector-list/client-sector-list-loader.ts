import "./client-sector-list.css";

// Loads the join card's sector list (client-sector-list.ts) at most once a
// minute per contest while the card is drawn, so a failed load is retried and
// a sector that frees up shows open again; and at once after a
// NO_LANDING_SITE refusal (which clears sectorListLoadedFor). The hosting panel registers where the player's hosted
// sectors come from (web only); without it there is no funding offer.
import type { ClientState } from "../client-state/client-state.js";
import { rallyApiOrigin } from "../client-rally-links/client-rally-links.js";
import { activeHostedSectorId, activeHostedSectorWsUrl } from "../client-hosted-sectors/client-hosted-sector-session.js";
import { buildSectorListRows, httpOriginOfWsUrl, parseSectorBoard, type HostedSectorListItem, type OpenSectorListItem, type SectorBoard } from "./client-sector-list.js";

type HostedSectorListSource = () => Promise<HostedSectorListItem[]>;
type OpenSectorListSource = () => Promise<OpenSectorListItem[]>;
// One slot each, set once at page load: the player's own sectors by mountHostedSectorsPanel, the public
// listing of open sectors by mountBootstrapSidePanels (web with hosted sectors on, guests included).
let hostedSource: HostedSectorListSource | undefined;
let openSource: OpenSectorListSource | undefined;

export const registerOpenSectorListSource = (source: OpenSectorListSource | undefined): void => {
  openSource = source;
};

export const registerHostedSectorListSource = (source: HostedSectorListSource | undefined): void => {
  hostedSource = source;
};

/** Funding a sector is offered only where the hosting panel is mounted (web, hosted sectors enabled). */
export const canFundSectors = (): boolean => hostedSource !== undefined;

type SectorListState = Pick<ClientState, "joinSeasonId" | "sectorListRows" | "sectorListLoadedFor">;

export type SectorListLoaderDeps = {
  state: SectorListState;
  /** The main gateway's WebSocket URL (the public Sector Contest). */
  wsUrl: string;
  renderHud: () => void;
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export const SECTOR_LIST_REFRESH_MS = 60_000;

const fetchBoard = async (origin: string | undefined, fetchImpl: typeof fetch): Promise<SectorBoard | undefined> =>
  origin ? fetchBoardAt(`${origin}/sector/board`, fetchImpl) : undefined;

// A server that accepts the connection and never answers must not hold up the list (the in-game Sectors button waits on it).
export const SECTOR_BOARD_TIMEOUT_MS = 8_000;

const timeoutSignal = (): AbortSignal | undefined =>
  typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(SECTOR_BOARD_TIMEOUT_MS) : undefined;

const fetchBoardAt = async (url: string, fetchImpl: typeof fetch): Promise<SectorBoard | undefined> => {
  try {
    const signal = timeoutSignal();
    const response = await fetchImpl(url, signal ? { signal } : undefined);
    return parseSectorBoard(await response.json());
  } catch {
    return undefined;
  }
};

export const loadSectorList = async (deps: Omit<SectorListLoaderDeps, "state" | "renderHud">) => {
  const fetchImpl = deps.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const hostedId = activeHostedSectorId();
  const hostedWsUrl = activeHostedSectorWsUrl();
  const [publicBoard, hereBoard, hostedSectors, openSectors] = await Promise.all([
    fetchBoard(rallyApiOrigin(deps.wsUrl), fetchImpl),
    hostedId && hostedWsUrl ? fetchBoard(httpOriginOfWsUrl(hostedWsUrl), fetchImpl) : Promise.resolve(undefined),
    hostedSource ? hostedSource().catch(() => [] as HostedSectorListItem[]) : Promise.resolve([] as HostedSectorListItem[]),
    openSource ? openSource().catch(() => [] as OpenSectorListItem[]) : Promise.resolve([] as OpenSectorListItem[])
  ]);
  // An open sector entered from the map is not one of the player's own, so its name comes from the listing.
  const hostedTitle = hostedSectors.find((sector) => sector.sectorId === hostedId)?.title ??
    openSectors.find((sector) => sector.sectorId === hostedId)?.title ?? "Your hosted sector";
  // The player's other open hosted sectors: their boards (Sector Map card, docs/sector-map-plan.md §4.1). The hosting
  // service sends each board it has read with the list; only one it has not read yet is fetched from the sector itself.
  const others = hostedSectors.filter((sector) => sector.state === "open" && sector.sectorId !== hostedId && (sector.board || sector.boardUrl));
  const otherBoards = await Promise.all(others.map(async (sector) =>
    [sector.sectorId, sector.board ?? await fetchBoardAt(sector.boardUrl as string, fetchImpl)] as const));
  const hostedBoards = new Map(otherBoards.filter((entry): entry is readonly [string, SectorBoard] => entry[1] !== undefined));
  return buildSectorListRows({
    publicBoard,
    ...(hostedId ? { hosted: { sectorId: hostedId, title: hostedTitle, board: hereBoard } } : {}),
    hostedSectors,
    hostedBoards,
    openSectors
  });
};

export const refreshSectorListIfNeeded = (deps: SectorListLoaderDeps): void => {
  const key = `${deps.state.joinSeasonId || "current"}:${Math.floor((deps.now ?? Date.now)() / SECTOR_LIST_REFRESH_MS)}`;
  if (deps.state.sectorListLoadedFor === key) return;
  deps.state.sectorListLoadedFor = key;
  void loadSectorList(deps).then((rows) => {
    deps.state.sectorListRows = rows;
    deps.renderHud();
  }, () => undefined);
};
