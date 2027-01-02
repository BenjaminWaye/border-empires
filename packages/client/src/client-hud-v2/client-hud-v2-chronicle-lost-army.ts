// The Chronicle's opening line when an army was beaten (standing regiments, staging only).
import type { PersonalActivityCard } from "@border-empires/game-domain";
import { nameOf, type PlayerNameLookup } from "../client-activity-dashboard/client-activity-dashboard-names.js";
import type { WelcomeBackSummary } from "../client-welcome-back/client-welcome-back.js";
import type { HeadlinePart } from "./client-hud-v2-chronicle-headline-figures.js";

/**
 * "Army beaten at (107, 144): 1 regiment lost to Insurgents, 2 fell back. An army that loses its tile goes home."; several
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
  const fellBack = lost.reduce((sum, card) => sum + (card.fellBack ?? 0), 0);
  const unit = (n: number): string => `${n} regiment${n === 1 ? "" : "s"}`;
  const fate = fellBack > 0 ? "beaten" : "destroyed";
  const what = lost.length === 1 ? `Army ${fate} at (${first.x}, ${first.y})` : `${lost.length} armies ${fate}`;
  const counts = [...(regiments > 0 || fellBack === 0 ? [`${unit(regiments)} lost${to}`] : []), ...(fellBack > 0 ? [`${unit(fellBack)} fell back home${regiments > 0 ? "" : to.replace(" to ", " from ")}`] : [])].join(", ");
  return [{ text: `${what}: ${counts}. ${lost.every((card) => card.purged) ? "An Aether Purge struck it; your own Aether Tower shields a flag" : `An army that loses its tile ${fellBack > 0 ? "falls back" : "falls with it"}`}.` }];
};

/** The server's own count would say the same again. */
export const withoutRegimentsLost = (summary: WelcomeBackSummary): WelcomeBackSummary => {
  const { regimentsLost: _told, ...rest } = summary;
  return rest;
};
