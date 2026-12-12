// Pure formatting for the Duke HUD and panel: durations, attention lines, body
// names and plain-language error messages (no raw code ever reaches the player).
import type { DukeAttentionItem, GalaxyBodyKind } from "./client-duke-types.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const formatDuration = (ms: number): string => {
  if (ms <= 0) return "any moment now";
  // Round to the shown unit first, so 23h 59m 40s reads "1d", never "23h 60m".
  const totalMinutes = Math.max(1, Math.round(ms / MINUTE));
  if (totalMinutes < 60) return `${totalMinutes}m`;
  if (totalMinutes < DAY / MINUTE) {
    const minutes = totalMinutes % 60;
    return minutes === 0 ? `${Math.floor(totalMinutes / 60)}h` : `${Math.floor(totalMinutes / 60)}h ${minutes}m`;
  }
  const totalHours = Math.round(ms / HOUR);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  return hours === 0 ? `${days}d` : `${days}d ${hours}h`;
};

export const formatAge = (at: number, now: number): string => {
  const ms = Math.max(0, now - at);
  return ms < HOUR ? "just now" : `${formatDuration(ms)} ago`;
};

export const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

export const BODY_NAMES: Record<GalaxyBodyKind, string> = {
  GAS_GIANT: "Gas giant",
  ASTEROID_BELT: "Asteroid belt",
  ICE_MOON: "Ice moon"
};

// One line per thing that needs the player, worded as a person would say it.
export const attentionText = (item: DukeAttentionItem, now: number): string => {
  switch (item.kind) {
    case "INCURSION_UNDEFENDED":
      return `Craft arriving at ${item.label} in ${formatDuration((item.at ?? now) - now)}. No Fighter there.`;
    case "INCURSION_DEFENDED":
      return `Craft arriving at ${item.label} in ${formatDuration((item.at ?? now) - now)}. Your Fighter will meet it.`;
    case "LOW_STABILITY":
      return `${item.label} is one or two hits from being contested.`;
    case "ORDER_READY":
      return `${item.label} has an order ready.`;
    case "FIGHTER_DAMAGED":
      return `A Fighter at ${item.label} is badly damaged.`;
    case "COURT_OFFER":
      return "The Court has an offer for you.";
    case "DECREE_READY":
      return "Your decree for the day is ready.";
    case "GRIEVANCE_AGAINST_YOU":
      return "A rival Duke has declared a grievance against you. Station Fighters at home.";
    case "FAVOR_REVOKED":
      return "The Court has turned a blind eye to you. Lend it a Fighter to win back its Favor.";
    case "WRIT_PENDING":
      return "A Court envoy is waiting for your answer.";
  }
};

export const ERROR_MESSAGES: Record<string, string> = {
  NOT_A_DUKE: "You need to hold a Planet to use this.",
  INVALID: "That isn't a valid choice.",
  NO_SUCH_SYSTEM: "You don't hold that system.",
  SLOT_BUSY: "This system is already building something. Wait for it to finish, or cancel it.",
  FIGHTER_CAP: "A system can't hold more than 3 Fighters.",
  PROBE_STOCK_CAP: "This system already holds 3 Probes. Launch one first.",
  NOTHING_TO_REPAIR: "None of the Fighters here is damaged.",
  NO_SUCH_BODY: "There is no such body in this system.",
  BODY_ALREADY_DEVELOPED: "That body already has a development.",
  NO_PROBE: "There is no Probe in this system. Build one first.",
  NO_FIGHTER: "There is no Fighter in this system. Build one first.",
  TOO_MANY_FLIGHTS: "Too many orders are already in flight. Wait for one to arrive.",
  OWN_SECTOR: "That's your own system.",
  NOT_SURVEYED: "Send a Probe there first: you can only raid systems you have surveyed.",
  COURT_HAS_FALLEN: "The Court has already fallen.",
  INSUFFICIENT_INFLUENCE: "You don't have that much Influence.",
  NO_PENDING_OFFER: "There is no Court offer waiting for you.",
  NOTHING_TO_CANCEL: "There is nothing to cancel.",
  GRIEVANCE_ALREADY_OPEN: "You already have a grievance open. Press it or let it run out first.",
  NOT_A_RIVAL: "That system isn't held by a rival Duke.",
  NO_PENDING_WRIT: "There is no Writ waiting for you.",
  NO_ROOM: "Every one of your systems already has 3 Fighters, counting those away on raids or lent to the Court.",
  TOO_MANY_LENT: "You already have a Fighter serving the Court.",
  COURT_AT_FULL_STRENGTH: "The Court is already at full strength and has nothing to gain from a Writ.",
  NO_BASE: "Establish a base on that body first.",
  BASE_ALREADY_THERE: "There is already a base on that body.",
  ALREADY_STABLE: "Stability is already full here.",
  NOT_NEEDED_BY_COURT: "The Court only takes Fighters from a Duke whose lead it is watching."
};

export const errorMessage = (failure: { code: string; availableAt?: number }, now: number, moveLockedUntil?: number | null): string => {
  if (failure.code === "ORDER_NOT_READY" || failure.code === "DECREE_NOT_READY") {
    const what = failure.code === "ORDER_NOT_READY" ? "This system's order" : "Your decree";
    return failure.availableAt === undefined ? `${what} for today is used.` : `${what} for today is used. Next in ${formatDuration(failure.availableAt - now)}.`;
  }
  if (failure.code === "LOCKED_BY_COURT_OFFER") {
    return moveLockedUntil
      ? `You accepted the Court's protection, so you can't Move Against the Court for another ${formatDuration(moveLockedUntil - now)}.`
      : "You accepted the Court's protection, so you can't Move Against the Court yet.";
  }
  return ERROR_MESSAGES[failure.code] ?? "That could not be done right now.";
};

export const HTTP_FALLBACK_MESSAGES: Record<number, string> = {
  401: "Sign in to use Duke actions.",
  403: "You need to hold a Planet to use this.",
  503: "The galactic layer is unavailable right now."
};

// What the jargon means, in the words a player would use.
export const COURT_STRENGTH_HELP =
  "Court Strength is the Court's grip on the galaxy. Every Sector a Duke captures and every Influence wagered against the Court weakens it. When it reaches 0 the Court falls and the Duke with the highest Domain Weight becomes Emperor.";
export const DOMAIN_WEIGHT_HELP =
  "Domain Weight is your score for the throne: your Planets and Outposts (worth more with higher Influence output), your Stability, and Influence you've wagered against the Court. The highest Domain Weight when the Court falls wins.";
export const STABILITY_HELP =
  "Stability is how firmly you hold a Sector, out of 100. Each hit that gets through costs 20. At 0 the Sector becomes contested and anyone can win it in a Defense Campaign.";
export const GRIEVANCE_HELP =
  "A grievance is a public claim against one rival for 14 days. Each of your raids that gets through on them earns 3 Renown and takes up to 3 of their Influence. Renown counts toward Domain Weight. A grievance that never lands a hit costs you 2 Renown.";
export const BLIND_EYE_HELP =
  "If your Domain Weight stays at least 1.5 times second place for a Cycle, the Court turns a blind eye to you: your weakest Sector loses 4 Stability each Cycle, the Court's protection stops covering you, and rivals can declare grievances against you for free, earning double Renown. Lending a Fighter to the Court for 7 days wins its Favor back.";
export const WARDEN_HELP =
  "Wardens are ancient machines that attack Planets. They are worst when the galaxy is young: the same few attacks are shared between every Planet, so each new Planet eases everyone's share.";

// Live preview under the Court wager slider. Domain Weight gains are fractional (wager / 5).
// Court Strength is floor(galaxy total committed / 5), so a wager lowers it by floor(wager / 5)
// or one more depending on the galaxy's remainder, and never below 0 (galaxy-court.ts).
export type CourtWagerPreview = { text: string; valid: boolean };
export const courtWagerPreview = (raw: number, influence: number, minWager: number, courtCurrent: number): CourtWagerPreview => {
  const wager = Math.floor(raw);
  if (!Number.isFinite(wager) || wager < minWager) return { text: `Wager at least ${minWager} Influence.`, valid: false };
  if (wager > influence) return { text: `You only have ${influence} Influence.`, valid: false };
  const gain = Math.round((wager / 5) * 10) / 10;
  const low = Math.floor(wager / 5);
  if (low >= courtCurrent) return { text: `Domain Weight +${gain} · the Court falls`, valid: true };
  const high = Math.min(courtCurrent, wager % 5 === 0 ? low : low + 1);
  return { text: `Domain Weight +${gain} · Court Strength −${low}${high > low ? ` or −${high}` : ""}`, valid: true };
};
