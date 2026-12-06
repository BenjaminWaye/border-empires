import { isHostedGalaxySeasonId } from "@border-empires/shared";
import type { CurrentSeasonSummary, SeasonArchiveRow, SeasonWinnerSnapshot } from "@border-empires/sim-protocol";

// The only fields buildSectorLabelIndex needs -- narrower than
// SeasonArchiveRow so a caller folding in an in-progress
// CurrentSeasonSummary (which has no mostTerritory/mostPoints/etc.) doesn't
// have to fabricate unrelated required fields just to build one of these.
export type SectorIndexArchive = {
  seasonId: string;
  seasonSequence: number;
  // `| undefined` alongside the `?` because exactOptionalPropertyTypes is on
  // and callers build these by spreading a SeasonArchiveRow/CurrentSeasonSummary
  // field through directly (assigning the key with an undefined value),
  // rather than omitting the key entirely.
  winner?: SeasonWinnerSnapshot | undefined;
  defenseCampaignTargetSeasonId?: string | undefined;
  // Open hosted sectors only: when the main gateway recorded the credit
  // (hosted-galaxy-credit/; SeasonArchiveRow.updatedAt of a hosted row).
  creditedAt?: number | undefined;
  // The number the main gateway stored for this contest (sector-numbering/).
  // Since 2026-12-06 every contest gets one when it starts and keeps it when
  // won; the numbers shown before then were stored as they were derived here.
  sectorNumber?: number | undefined;
};

// Player-facing "Sector" numbering (docs/galactic-campaign-design.md): a
// territory's permanent identity is its original claiming season's seasonId
// (see galaxy-defense-campaign-store.ts's originalSeasonId). A Sector number
// is stored per contest by sector-numbering/ and read from
// SectorIndexArchive.sectorNumber. The derived rank below is how the numbers
// shown before storage were made: sector-numbering/ seeds its store from it
// once, and it remains the fallback for a win read without a stored number.
export type SectorCampaign = { kind: "FRONTIER" } | { kind: "CONTESTATION"; ordinal: number };

export type SectorLabel = {
  // The stored number when there is one. Otherwise a 1-based rank among
  // Frontier wins in contest order, after the highest stored number --
  // deliberately NOT the raw seasonSequence (which also counts Defense
  // Campaign seasons).
  sectorNumber: number;
  campaign: SectorCampaign;
};

// An open hosted sector's crowning carries the sequence of the last public
// contest that had ended when it was credited (hosted-galaxy-credit/): it
// ranks after that contest and before the next, hosted ones among themselves
// in the order their credits were recorded (never by the hosted server's
// crowning time, which a late credit would slot in before a Sector already
// shown). Numbers already given therefore never move.
const contestOrderKey = (archive: SectorIndexArchive): number => archive.seasonSequence + (isHostedGalaxySeasonId(archive.seasonId) ? 0.5 : 0);
export const byContestOrder = (a: SectorIndexArchive, b: SectorIndexArchive): number =>
  contestOrderKey(a) - contestOrderKey(b) || (a.creditedAt ?? 0) - (b.creditedAt ?? 0) || (a.seasonId < b.seasonId ? -1 : a.seasonId > b.seasonId ? 1 : 0);

const isFrontierWin = (archive: SectorIndexArchive): boolean => Boolean(archive.winner) && !archive.defenseCampaignTargetSeasonId;

// One O(n log n) pass over every archive, keyed by each archive's own
// seasonId so callers can look up the label for whichever season they're
// currently rendering (a Frontier win, or a Defense Campaign fought over an
// earlier one). Archives that are neither a Frontier win nor a Defense
// Campaign targeting a known Frontier win are omitted from the result --
// callers should treat a missing entry as "no sector label available" (e.g.
// an ordinary season nobody won outright, which awarded Stipends but never
// created a territory).
export const buildSectorLabelIndex = (archives: readonly SectorIndexArchive[]): Map<string, SectorLabel> => {
  const index = new Map<string, SectorLabel>();

  const frontierWins = archives.filter(isFrontierWin).slice().sort(byContestOrder);
  const sectorNumberBySeasonId = new Map<string, number>();
  // Unstored wins rank after every stored number the reader can see, won or not (a contest that ended
  // unwon keeps its number unused), so the fallback does not take a number already given to one of them.
  let next = archives.reduce((highest, archive) => Math.max(highest, archive.sectorNumber ?? 0), 0) + 1;
  for (const archive of frontierWins) {
    const sectorNumber = archive.sectorNumber ?? next++;
    sectorNumberBySeasonId.set(archive.seasonId, sectorNumber);
    index.set(archive.seasonId, { sectorNumber, campaign: { kind: "FRONTIER" } });
  }

  const contestationsByTarget = new Map<string, SectorIndexArchive[]>();
  for (const archive of archives) {
    if (!archive.defenseCampaignTargetSeasonId) continue;
    const list = contestationsByTarget.get(archive.defenseCampaignTargetSeasonId);
    if (list) list.push(archive);
    else contestationsByTarget.set(archive.defenseCampaignTargetSeasonId, [archive]);
  }

  for (const [targetSeasonId, contestations] of contestationsByTarget) {
    const sectorNumber = sectorNumberBySeasonId.get(targetSeasonId);
    // Defensive only -- a Defense Campaign should never target a season that
    // isn't a recorded Frontier win, but an unresolvable target must not
    // throw here since this runs on every galaxy read.
    if (sectorNumber === undefined) continue;
    contestations
      .slice()
      .sort((a, b) => a.seasonSequence - b.seasonSequence)
      .forEach((archive, i) => {
        index.set(archive.seasonId, { sectorNumber, campaign: { kind: "CONTESTATION", ordinal: i + 1 } });
      });
  }

  return index;
};

// The index input every reader builds the same way: the archives, plus the
// current season once it has ended but not yet rolled over -- otherwise its
// own number would be computed as if it didn't exist yet, undercounting it
// relative to any Frontier win that comes after it.
export const sectorIndexArchives = (
  archives: readonly SeasonArchiveRow[],
  current: CurrentSeasonSummary | undefined
): SectorIndexArchive[] => {
  const input: SectorIndexArchive[] = archives.map((a) => ({
    seasonId: a.seasonId,
    seasonSequence: a.seasonSequence,
    winner: a.winner,
    defenseCampaignTargetSeasonId: a.defenseCampaignTargetSeasonId,
    ...(isHostedGalaxySeasonId(a.seasonId) ? { creditedAt: a.updatedAt } : {}),
    ...(a.sectorNumber !== undefined ? { sectorNumber: a.sectorNumber } : {})
  }));
  if (current?.status === "ended" && !input.some((a) => a.seasonId === current.seasonId)) {
    input.push({
      seasonId: current.seasonId,
      seasonSequence: current.seasonSequence,
      winner: current.seasonWinner,
      defenseCampaignTargetSeasonId: current.defenseCampaignTargetSeasonId,
      ...(current.sectorNumber !== undefined ? { sectorNumber: current.sectorNumber } : {})
    });
  }
  return input;
};
