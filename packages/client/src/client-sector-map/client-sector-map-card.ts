// The sector card for a sector this page is not on (docs/sector-map-plan.md
// §4.1). It is the join card moved onto the map: the same honest warning
// (contest day, landing manpower, difficulty) built from that sector's own
// board, its top-5 Current Standings, and one button. The card for the
// sector this page is on is the join card itself (client-join-season-overlay.ts).
//
// Land here carries the hosted panel's own Enter / Leave attributes, so the
// reload onto the other server is the existing flow; the map's binding only
// adds the land intent first (client-sector-land-intent.ts).
import { lateJoinFacts, lateJoinWarningHtml } from "../client-join-season-late-join/client-join-season-late-join.js";
import type { SectorBoardStanding, SectorListRow } from "../client-sector-list/client-sector-list.js";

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

const landButtonHtml = (row: SectorListRow): string => {
  if (row.here) return "";
  if (row.full) return `<button type="button" class="panel-btn" disabled>Full</button>`;
  const season = escapeHtml(row.board?.seasonId ?? "");
  if (row.action === "public") {
    return `<button type="button" class="panel-btn season-lobby-lets-go-btn" data-sector-land="public" data-sector-season="${season}" data-hosted-sectors-leave>Land here</button>`;
  }
  if (row.action === "enter-hosted" && row.sectorId) {
    const id = escapeHtml(row.sectorId);
    return `<button type="button" class="panel-btn season-lobby-lets-go-btn" data-sector-land="hosted:${id}" data-sector-season="${season}" data-hosted-sectors-enter="${id}">Land here</button>`;
  }
  return "";
};

/** The card for one sector. A hosted sector runs a single contest, so it never suggests waiting for the next one. */
export const sectorCardHtml = (row: SectorListRow, nowMs: number): string => {
  const facts = row.board?.startedAt ? lateJoinFacts(nowMs, row.board.startedAt) : undefined;
  const warning = facts ? lateJoinWarningHtml(facts, row.action === "enter-hosted") : "";
  const meta = row.full ? `${row.detail} · ${row.fullReason}` : row.detail;
  return `
    <div class="respawn-modal card sector-card" role="dialog" aria-labelledby="sector-card-title" data-sector-card="${escapeHtml(row.key)}">
      <div class="respawn-modal-scroll">
        <div class="respawn-kicker">Sector Contest</div>
        <h2 id="sector-card-title" class="respawn-title">${escapeHtml(row.title)}</h2>
        <p class="respawn-summary sector-card-meta">${row.here ? '<span class="sector-list-here">You are here</span> ' : ""}${escapeHtml(meta)}</p>
        ${warning}
        <section class="respawn-section respawn-actions">${landButtonHtml(row)}</section>
        ${sectorStandingsHtml(row.board?.standings)}
      </div>
    </div>`;
};
