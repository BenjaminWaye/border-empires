// The Chronicle's opening line when an army was destroyed (standing regiments, staging only).
import type { PersonalActivityCard } from "@border-empires/game-domain";
import { nameOf, type PlayerNameLookup } from "../client-activity-dashboard/client-activity-dashboard-names.js";
import type { WelcomeBackSummary } from "../client-welcome-back/client-welcome-back.js";
import type { HeadlinePart } from "./client-hud-v2-chronicle-headline-figures.js";

/**
 * "Army destroyed at (107, 144): 3 regiments lost to Insurgents. An army falls with the tile it stands on."; several
 * are added up. Without the reason a player trained the next one not knowing what had gone wrong (six-player playtest
 * 2027-01-01, pt-grandparent).
 */
export const lostArmiesLine = (cards: readonly PersonalActivityCard[], names: PlayerNameLookup): HeadlinePart[] | undefined => {
  const lost = cards.filter((card): card is Extract<PersonalActivityCard, { kind: "MUSTER_CAPTURED" | "MUSTER_LOST" }> => card.kind === "MUSTER_LOST");
  const first = lost[0];
  if (!first) return undefined;
  const regiments = lost.reduce((sum, card) => sum + (card.regiments ?? 0), 0);
  const by = new Set(lost.map((card) => card.counterpartyPlayerId));
  const to = by.size === 1 && first.counterpartyPlayerId ? ` to ${nameOf(first.counterpartyPlayerId, names)}` : "";
  const what = lost.length === 1 ? `Army destroyed at (${first.x}, ${first.y})` : `${lost.length} armies destroyed`;
  return [{ text: `${what}: ${regiments} regiment${regiments === 1 ? "" : "s"} lost${to}. An army falls with the tile it stands on.` }];
};

/** The server's own count would say the same again. */
export const withoutRegimentsLost = (summary: WelcomeBackSummary): WelcomeBackSummary => {
  const { regimentsLost: _told, ...rest } = summary;
  return rest;
};
