import type { DomainPlayer } from "@border-empires/game-domain";
import {
  SCOUT_DRONE_MESSAGE_TYPE,
  SCOUT_SURVEY_MAX_HOUSES,
  SCOUT_SURVEY_TOWN_COIN,
  surveyHouseCoin,
  type ScoutDronePayload,
  type ScoutReportFindings,
  type ScoutSurveyBounty
} from "@border-empires/shared";

// Pays the Court's survey bounty when a drone lands: towns on new ground, and each rival House charted for the
// first time. It reads only the flight's own report, whose finds are tiles this drone's reveal showed the player
// first (scout-drone-findings.ts), so an ally's sight, Reveal Empire, a waystation look or land in view at a
// landing never pays. AI Houses' drones are paid the same.
//
// A town pays once because its tile is explored after that (the explored memory, in every snapshot; after
// a crash, ground explored since the last one can pay again). A House
// owns many tiles, so the paid ones are kept on the player (`chartedHouseIds`): saved in snapshots, and replayed
// with the treasury from the landing message's `surveyPaid` since the last one.

type SurveyPlayer = Pick<DomainPlayer, "points" | "chartedHouseIds">;

export const SURVEY_BOUNTY_OUTCOMES = ["town", "house", "house_known", "house_list_full"] as const;
type SurveyBountyOutcome = (typeof SURVEY_BOUNTY_OUTCOMES)[number];
const totals: Record<SurveyBountyOutcome, number> = { town: 0, house: 0, house_known: 0, house_list_full: 0 };

/** Lines for /metrics: every find that paid, and every House that didn't. */
export const renderScoutSurveyBountyPrometheusLines = (): string[] => [
  "# TYPE sim_scout_survey_bounty_total counter",
  ...SURVEY_BOUNTY_OUTCOMES.map((outcome) => `sim_scout_survey_bounty_total{outcome="${outcome}"} ${totals[outcome]}`)
];

export type SurveyPayment = { bounty: ScoutSurveyBounty; paid: NonNullable<ScoutDronePayload["surveyPaid"]> };

/** Credits the player for the flight's new finds. Undefined when nothing in it pays. */
export const paySurveyBounty = (player: SurveyPlayer | undefined, report: ScoutReportFindings): SurveyPayment | undefined => {
  if (!player) return undefined;
  const charted = new Set(player.chartedHouseIds);
  const newHouses: string[] = [];
  for (const houseId of report.empiresSighted) {
    if (charted.has(houseId)) totals.house_known += 1;
    else if (charted.size >= SCOUT_SURVEY_MAX_HOUSES) totals.house_list_full += 1;
    else {
      charted.add(houseId);
      newHouses.push(houseId);
    }
  }
  const coin = report.towns * SCOUT_SURVEY_TOWN_COIN + surveyHouseCoin(charted.size - newHouses.length, newHouses.length);
  if (coin <= 0) return undefined;
  totals.town += report.towns;
  totals.house += newHouses.length;
  if (newHouses.length > 0) player.chartedHouseIds = [...charted];
  player.points += coin;
  return { bounty: { coin, towns: report.towns, houses: newHouses.length }, paid: { houseIds: newHouses, balance: player.points } };
};

/** The one SCOUT_DRONE message a restart must replay (simulation-persistence-queue.ts): a landing that paid. The rest are live-only. */
export const isSurveyPaidLanding = (event: { messageType: string; payloadJson: string }): boolean =>
  event.messageType === SCOUT_DRONE_MESSAGE_TYPE && event.payloadJson.includes('"surveyPaid":');

/** Event replay: a landing that paid sets the treasury it left and the Houses it paid for. Resends carry no `surveyPaid`. */
export const applyRecoveredSurveyBounty = (
  players: ReadonlyArray<{ id: string; points?: number; chartedHouseIds?: string[] }>,
  playerId: string,
  payloadJson: string
): void => {
  const player = players.find((entry) => entry.id === playerId);
  if (!player) return;
  const { surveyPaid } = JSON.parse(payloadJson) as Partial<ScoutDronePayload>;
  if (!surveyPaid || typeof surveyPaid.balance !== "number" || !Array.isArray(surveyPaid.houseIds)) return;
  player.points = surveyPaid.balance;
  if (surveyPaid.houseIds.length > 0) player.chartedHouseIds = [...new Set([...(player.chartedHouseIds ?? []), ...surveyPaid.houseIds])];
};
