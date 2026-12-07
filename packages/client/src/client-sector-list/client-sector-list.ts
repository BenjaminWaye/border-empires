// The sector list on the join card (GDD §6, owner decision 2026-11-27): the
// Sector Contests running now that this player can play in, each greyed out
// when full (every House place taken, or no viable landing site left), and,
// when none has room, the offer to fund a new sector.
//
// Rows: the public Sector Contest (its board on the main gateway), the hosted
// sector this page plays on (its own server's board) and the player's other
// open hosted sectors (from the hosting service). A hosted sector the player
// belongs to already holds their place; whether it is full is known only for
// the sector this page is on (its own board).
// Hosted sectors are web-only; the apps list the public sector alone and
// never offer funding (docs/app-store-purchase-rules.md).

import { IMPERIAL_SECTOR_NAME, parseSectorBoard, sectorTitle, type SectorBoard, type SectorBoardStanding } from "@border-empires/shared";

export { parseSectorBoard, type SectorBoard, type SectorBoardStanding };

/** `boardUrl`: the sector's public board, checked against its own host before it is listed (client-hosted-sectors-panel.ts).
 * `board`: that board as the hosting service last read it, so the client need not fetch it (sector-control's board cache). */
export type HostedSectorListItem = { sectorId: string; state: string; title: string; boardUrl?: string; board?: SectorBoard };

/** "enter-open": an open sector from the public listing, entered with its address alone (no ticket). */
export type SectorListAction = "land" | "public" | "enter-hosted" | "enter-open" | "none";
export type SectorListRow = {
  key: string;
  title: string;
  detail: string;
  here: boolean;
  full: boolean;
  /** Full because no viable landing site is left. Only this blocks Land now: a sector at its
   * House cap still takes a player with a reserved place, and refuses others with the waitlist. */
  noLandingSite: boolean;
  fullReason: string;
  action: SectorListAction;
  sectorId?: string;
  /** An open sector's game socket, from the listing (checked against its own host when parsed). */
  wsUrl?: string;
  /** The sector's board, when it was read: the Sector Map's card shows its day and standings. */
  board?: SectorBoard;
  /** The galaxy star an open sector sits on (galaxyStarPoint): the Sector Map draws it there. */
  starIndex?: number;
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** The http(s) origin of a game server's WebSocket URL. */
export const httpOriginOfWsUrl = (wsUrl: string): string | undefined => {
  try {
    const url = new URL(wsUrl);
    const protocol = url.protocol === "wss:" ? "https:" : url.protocol === "ws:" ? "http:" : url.protocol;
    return `${protocol}//${url.host}`;
  } catch {
    return undefined;
  }
};

export const boardFullReason = (board: SectorBoard): string =>
  !board.full ? "" : board.noLandingSite ? "Full: no landing site left" : "Full: every House place is taken";

// The cap counts player Houses only; Diplomacy lists the AI Houses too. Saying "player" and adding the AI
// count keeps the two screens from contradicting (first-15 playtest 2026-11-28: "3 of 50 Houses" beside
// "Not met yet · 23").
const housesDetail = (board: SectorBoard): string => {
  const players = board.maxHouses > 0 ? `${board.houses} of ${board.maxHouses} player Houses` : `${board.houses} player Houses`;
  return board.aiHouses ? `${players} + ${board.aiHouses} AI` : players;
};

// A row is titled with its Sector number when the board gives one: "Sector #043 · Imperial Sector".
const boardRow = (key: string, title: string, board: SectorBoard, here: boolean, action: SectorListAction, sectorId?: string): SectorListRow => ({
  key,
  title: sectorTitle(title, board.sectorNumber),
  detail: housesDetail(board),
  here,
  full: board.full,
  noLandingSite: board.noLandingSite,
  fullReason: boardFullReason(board),
  action: board.full ? "none" : action,
  ...(sectorId ? { sectorId } : {}),
  board
});

export type SectorListInput = {
  publicBoard?: SectorBoard | undefined;
  /** This page's hosted sector, when it plays on one. */
  hosted?: { sectorId: string; title: string; board?: SectorBoard | undefined } | undefined;
  /** The player's hosted sectors from the hosting service. */
  hostedSectors?: readonly HostedSectorListItem[];
  /** Boards read for the player's other hosted sectors, by sector id. */
  hostedBoards?: ReadonlyMap<string, SectorBoard>;
  /** Open sectors from the hosting service's public listing; one already listed above is skipped. */
  openSectors?: readonly OpenSectorListItem[];
};

/** One open sector as the public listing gives it (client-open-sector-listing.ts parses it). */
export type OpenSectorListItem = { sectorId: string; title: string; wsUrl: string; board: SectorBoard; starIndex?: number };

export const buildSectorListRows = ({ publicBoard, hosted, hostedSectors = [], hostedBoards, openSectors = [] }: SectorListInput): SectorListRow[] => {
  const rows: SectorListRow[] = [];
  if (hosted?.board) rows.push(boardRow(`hosted:${hosted.sectorId}`, hosted.title, hosted.board, true, "land", hosted.sectorId));
  if (publicBoard && publicBoard.status === "active") rows.push(boardRow("public", IMPERIAL_SECTOR_NAME, publicBoard, !hosted, hosted ? "public" : "land"));
  for (const sector of hostedSectors) {
    if (sector.state !== "open" || sector.sectorId === hosted?.sectorId) continue;
    const sectorBoard = hostedBoards?.get(sector.sectorId);
    if (sectorBoard) {
      rows.push(boardRow(`hosted:${sector.sectorId}`, sector.title, sectorBoard, false, "enter-hosted", sector.sectorId));
      continue;
    }
    rows.push({ key: `hosted:${sector.sectorId}`, title: sector.title, detail: "Your hosted sector", here: false, full: false, noLandingSite: false, fullReason: "", action: "enter-hosted", sectorId: sector.sectorId });
  }
  const listed = new Set(rows.map((row) => row.key));
  // This page's own sector, even when its board could not be read: it is never offered as another sector to enter.
  if (hosted) listed.add(`hosted:${hosted.sectorId}`);
  for (const sector of openSectors) {
    const key = `hosted:${sector.sectorId}`;
    if (listed.has(key)) continue;
    listed.add(key);
    rows.push({ ...boardRow(key, sector.title, sector.board, false, "enter-open", sector.sectorId), wsUrl: sector.wsUrl, ...(sector.starIndex !== undefined ? { starIndex: sector.starIndex } : {}) });
  }
  return rows;
};

export const anySectorOpen = (rows: readonly SectorListRow[]): boolean => rows.some((row) => !row.full);

/** The join card offers funding only once the free public sector is full (owner, 2026-12-07): until then a new
 * sector is for Dukes, from Space View, or for players a backer sends an invite link. No landing site left counts
 * as full; with no public row (its board did not load) the old rule stands: every listed sector full. */
export const publicSectorFull = (rows: readonly SectorListRow[]): boolean => {
  const publicRow = rows.find((row) => row.key === "public");
  if (publicRow) return publicRow.full || publicRow.noLandingSite;
  return rows.length > 0 && !anySectorOpen(rows);
};

/** The attributes client-open-sector-entry.ts acts on: an open sector is entered with its address alone. */
export const openEntryAttrs = (row: SectorListRow): string =>
  `data-sector-enter-open="${escapeHtml(row.sectorId ?? "")}" data-sector-ws="${escapeHtml(row.wsUrl ?? "")}"`;

const rowButtonHtml = (row: SectorListRow): string => {
  if (row.full) return `<button type="button" class="panel-btn" disabled>Full</button>`;
  if (row.action === "public") return `<button type="button" class="panel-btn" data-hosted-sectors-leave>Go there</button>`;
  if (row.action === "enter-hosted" && row.sectorId) return `<button type="button" class="panel-btn" data-hosted-sectors-enter="${escapeHtml(row.sectorId)}">Enter</button>`;
  if (row.action === "enter-open") return `<button type="button" class="panel-btn" ${openEntryAttrs(row)}>Enter</button>`;
  return "";
};

/** Open sectors the list shows by name when the Sector Map is not drawn; the listing can hold 1,000. */
export const OPEN_LIST_MAX = 8;

/** The player's own rows, then the first open sectors with room (full ones only if room is short), and a count of the rest. */
const listedRows = (rows: readonly SectorListRow[]): { shown: SectorListRow[]; moreOpen: number } => {
  const isOpen = (row: SectorListRow): boolean => row.wsUrl !== undefined && !row.here;
  const open = rows.filter(isOpen);
  const picked = new Set([...open.filter((row) => !row.full), ...open.filter((row) => row.full)].slice(0, OPEN_LIST_MAX));
  return { shown: rows.filter((row) => !isOpen(row) || picked.has(row)), moreOpen: open.length - picked.size };
};

/** The list, plus "Fund a new sector" when funding is offered here and either no listed sector has
 * room or alwaysOfferFunding (the join card gates `canFund` on publicSectorFull itself). */
export const sectorListHtml = (rows: readonly SectorListRow[], canFund: boolean, alwaysOfferFunding = false): string => {
  if (rows.length === 0 && !(canFund && alwaysOfferFunding)) return "";
  const allFull = rows.length > 0 && !anySectorOpen(rows);
  const { shown, moreOpen } = listedRows(rows);
  const more = moreOpen > 0 ? `<li class="sector-list-row sector-list-more"><span class="sector-list-meta">${moreOpen} more open ${moreOpen === 1 ? "sector" : "sectors"}</span></li>` : "";
  const items = shown.map((row) => `
      <li class="sector-list-row${row.full ? " is-full" : ""}${row.here ? " is-here" : ""}" data-sector-row="${escapeHtml(row.key)}"${row.full ? ' aria-disabled="true"' : ""}>
        <div><strong>${escapeHtml(row.title)}</strong>${row.here ? ' <span class="sector-list-here">You are here</span>' : ""}
          <span class="sector-list-meta">${escapeHtml(row.full ? `${row.detail} · ${row.fullReason}` : row.detail)}</span></div>
        <div class="sector-list-action">${row.here ? "" : rowButtonHtml(row)}</div>
      </li>`).join("") + more;
  const fund = canFund && (allFull || alwaysOfferFunding)
    ? `${allFull ? '<p class="respawn-summary">Every Sector Contest is full right now.</p>' : ""}<button type="button" class="panel-btn" data-hosted-sectors-open="host">Fund a new sector</button>`
    : "";
  return `<section class="respawn-section sector-list" aria-label="Sector Contests"><h3 class="sector-list-title">Sector Contests now</h3>${items ? `<ul class="sector-list-rows">${items}</ul>` : ""}${fund}</section>`;
};
