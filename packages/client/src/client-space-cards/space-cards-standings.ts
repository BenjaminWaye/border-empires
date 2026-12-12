// The race for the throne as a list: every Duke by Domain, your own row
// marked. Opened by pressing the race bar, which on its own only says how far
// behind the leader you are, not who the leader is (player report 2026-12-12).
import { escapeHtml } from "../client-duke-panel/client-duke-escape.js";
import type { DukeStatus } from "../client-duke-panel/client-duke-types.js";

export type StandingRow = { rank: number; label: string; weight: number; me: boolean; isAi: boolean };

// Rivals come sorted by Domain. Your own row goes where the server ranked you,
// so the list always agrees with "rank #N" on the bar.
export const standingRows = (status: DukeStatus): StandingRow[] => {
  const rivals = [...(status.politics?.rivals ?? [])].sort((a, b) => b.weight - a.weight);
  const rows: Omit<StandingRow, "rank">[] = rivals.map((r) => ({ label: r.label, weight: r.weight, me: false, isAi: r.isAi }));
  const at = Math.min(Math.max(status.meters.rank - 1, 0), rows.length);
  rows.splice(at, 0, { label: "You", weight: status.meters.domainWeight, me: true, isAi: false });
  return rows.map((row, i) => ({ ...row, rank: i + 1 }));
};

export const standingsHtml = (status: DukeStatus): string => {
  const rows = standingRows(status)
    .map(
      (r) => `<li class="sc-standing${r.me ? " sc-standing-me" : ""}"${r.me ? ` aria-current="true"` : ""}>
        <span class="sc-standing-rank">#${r.rank}</span>
        <span class="sc-standing-name">${escapeHtml(r.label)}${r.isAi ? ` <small class="sc-standing-ai" title="Computer-run Duke">AI</small>` : ""}</span>
        <b class="sc-standing-weight">${Math.round(r.weight)}</b>
      </li>`
    )
    .join("");
  // An older gateway sends no politics at all: say the list is missing, not that you stand alone.
  const note = !status.politics
    ? `<p class="sc-standings-note">Rival standings are not available right now.</p>`
    : status.politics.rivals.length === 0
      ? `<p class="sc-standings-note">No rival Dukes hold a world yet.</p>`
      : "";
  return `<section class="sc-standings" id="sc-standings" data-sc-standings-panel aria-label="Standings">
    <div class="sc-standings-head"><h2>Standings · Domain</h2><button type="button" class="sc-link" data-sc-standings-close aria-label="Close standings">Close</button></div>
    <ol class="sc-standings-list">${rows}</ol>${note}
    <p class="sc-standings-note">The strongest Duke when the Court falls becomes Emperor.</p>
  </section>`;
};
