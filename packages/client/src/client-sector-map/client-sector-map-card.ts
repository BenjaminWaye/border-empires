// The sector card for a sector this page is not on (docs/sector-map-plan.md
// §4.1). It is the join card moved onto the map: the same honest warning
// (contest day, landing manpower, difficulty by the leader's size) built from
// that sector's own board, its top-5 Current Standings, and one button. The
// card for the sector this page is on is the join card itself
// (client-join-season-overlay.ts); in game it shows only "You are here".
//
// Land here lands on arrival without a second card (client-sector-land-intent.ts),
// so it is offered only when this card showed the whole warning: the board was
// read, the contest is running and has a landing site. Otherwise the button
// just goes there, and that server's own join card asks as usual.
//
// Both buttons carry the hosted panel's own Enter / Leave attributes, so the
// reload onto the other server is the existing flow.
import { lateJoinFacts, lateJoinWarningHtml, type LateJoinFacts } from "../client-join-season-late-join/client-join-season-late-join.js";
import { openEntryAttrs, type SectorBoardStanding, type SectorListRow } from "../client-sector-list/client-sector-list.js";

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const formatScore = (value: number): string => Math.round(value).toLocaleString("en-US");

/** House names are chosen by players on another server: always escaped. */
export const sectorStandingsHtml = (standings: readonly SectorBoardStanding[] | undefined): string => {
  if (!standings || standings.length === 0) return "";
  const rows = standings
    .map((row) => `<li><span class="sector-card-rank">${row.rank}</span><span class="sector-card-house">${escapeHtml(row.name)}</span><span class="sector-card-score">${formatScore(row.score)}</span></li>`)
    .join("");
  return `<section class="respawn-section sector-card-standings" aria-label="Current Standings"><h3 class="sector-list-title">Current Standings</h3><ol>${rows}</ol></section>`;
};

/** The facts the warning needs, or undefined when this card cannot state them (no board, not running). */
export const sectorCardFacts = (row: SectorListRow, nowMs: number): LateJoinFacts | undefined => {
  const board = row.board;
  if (!board || board.status !== "active" || !board.startedAt) return undefined;
  return lateJoinFacts(nowMs, board.startedAt);
};

/** Land here (landing on arrival) needs the whole warning on this card and a contest that can take a House. */
const canLandOnArrival = (row: SectorListRow, facts: LateJoinFacts | undefined): boolean =>
  facts !== undefined && Boolean(row.board?.seasonId) && !row.full && !row.noLandingSite;

const goButtonHtml = (row: SectorListRow, intentAttrs: string, label: string): string => {
  const primary = intentAttrs ? " season-lobby-lets-go-btn" : "";
  if (row.action === "public") return `<button type="button" class="panel-btn${primary}" ${intentAttrs} data-hosted-sectors-leave>${label}</button>`;
  if (row.action === "enter-hosted" && row.sectorId) {
    return `<button type="button" class="panel-btn${primary}" ${intentAttrs} data-hosted-sectors-enter="${escapeHtml(row.sectorId)}">${label}</button>`;
  }
  if (row.action === "enter-open" && row.sectorId && row.wsUrl) return `<button type="button" class="panel-btn${primary}" ${intentAttrs} ${openEntryAttrs(row)}>${label}</button>`;
  return "";
};

const actionButtonHtml = (row: SectorListRow, facts: LateJoinFacts | undefined): string => {
  // In game (the join card has its own card for this page's sector): back into the contest.
  if (row.here) return `<button type="button" class="panel-btn season-lobby-lets-go-btn" data-sector-map-close>Return</button>`;
  if (row.full) return `<button type="button" class="panel-btn" disabled>Full</button>`;
  if (!canLandOnArrival(row, facts)) return goButtonHtml(row, "", "Go there");
  const target = row.action === "public" ? "public" : `hosted:${row.sectorId ?? ""}`;
  return goButtonHtml(row, `data-sector-land="${escapeHtml(target)}" data-sector-season="${escapeHtml(row.board?.seasonId ?? "")}"`, "Land here");
};

/**
 * The card for one sector. `backToKey`: this page's sector, for a Back button (the join card's own
 * buttons live on that sector's card). The warning never suggests waiting: this card has no wait button.
 */
export const sectorCardHtml = (row: SectorListRow, nowMs: number, backToKey = ""): string => {
  const facts = row.here ? undefined : sectorCardFacts(row, nowMs);
  const warning = facts ? lateJoinWarningHtml(facts, true, row.board?.leaderTiles) : "";
  const meta = row.full ? `${row.detail} · ${row.fullReason}` : row.noLandingSite ? `${row.detail} · Full: no landing site left` : row.detail;
  const back = backToKey && !row.here ? `<button type="button" class="panel-btn" data-sector-map-select="${escapeHtml(backToKey)}">Back</button>` : "";
  return `
    <div class="respawn-modal card sector-card" role="dialog" aria-labelledby="sector-card-title" data-sector-card="${escapeHtml(row.key)}">
      <div class="respawn-modal-scroll">
        <div class="respawn-kicker">Sector Contest</div>
        <h2 id="sector-card-title" class="respawn-title">${escapeHtml(row.title)}</h2>
        <p class="respawn-summary sector-card-meta">${row.here ? '<span class="sector-list-here">You are here</span> ' : ""}${escapeHtml(meta)}</p>
        ${warning}
        <section class="respawn-section respawn-actions">${actionButtonHtml(row, facts)}${back}</section>
        ${sectorStandingsHtml(row.board?.standings)}
      </div>
    </div>`;
};

/**
 * The card for an unclaimed star (owner direction 2026-12-04): funding a new sector puts it on this star.
 * The button is the hosted panel's own "Fund a new sector" opener, carrying the star.
 */
export const unclaimedStarCardHtml = (star: number, backToKey = ""): string => {
  const back = backToKey ? `<button type="button" class="panel-btn" data-sector-map-select="${escapeHtml(backToKey)}">Back</button>` : "";
  return `
    <div class="respawn-modal card sector-card is-star" role="dialog" aria-labelledby="sector-card-title" data-sector-card="star:${star}">
      <div class="respawn-modal-scroll">
        <div class="respawn-kicker">Unclaimed star</div>
        <h2 id="sector-card-title" class="respawn-title">Star ${star + 1}</h2>
        <p class="respawn-summary sector-card-meta">No sector here yet. Fund one and its contest is fought on this star.</p>
        <section class="respawn-section respawn-actions"><button type="button" class="panel-btn season-lobby-lets-go-btn" data-hosted-sectors-open="host" data-sector-star="${star}">Fund a new sector here</button>${back}</section>
      </div>
    </div>`;
};
