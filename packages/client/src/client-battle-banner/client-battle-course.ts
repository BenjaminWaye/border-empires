// A battle as it goes, for the banner of the fight under way. The server works the whole fight out as it starts and sends
// its rounds to the attacker (sim-protocol battleCourse); this plays them over the fight's 15 seconds. Three of six
// players wrote they never saw their regiments fight (six-player playtest 2026-12-31: pt-warlord, pt-techtree, pt-predator).
import { COMBAT_LOCK_MS } from "@border-empires/shared";

export type BattleCourse = ReadonlyArray<readonly [mine: number, theirs: number]>;
export type WatchedFight = {
  x: number;
  y: number;
  odds?: number | undefined;
  /** The regiments reach the ground. */
  startsAt?: number | undefined;
  endsAt: number;
  course?: BattleCourse | undefined;
  /** Who wins: where the line of a fight without rounds (an Insurgent camp) ends. */
  won?: boolean | undefined;
};

/** What the banner draws: each side's strength and how much of it is left, or only where the line between them stands. */
export type FightLook = { mine: number; theirs: number; mineShare: number; theirsShare: number } | { line: number };

/** The last state stays up this long before the result. */
const SETTLE_MS = 1_500;
/** How far the line of a fight without rounds swings on its way, at most. */
const SWING = 0.16;
/** A lead smaller than this is anyone's fight. */
const EVEN_LEAD = 0.1;
const LINE_WON = 0.94;
const LINE_LOST = 0.06;

export const battleCourseFrom = (raw: unknown): BattleCourse | undefined => {
  if (!Array.isArray(raw) || raw.length < 2) return undefined;
  const ok = raw.every((step) => Array.isArray(step) && step.length === 2 && step.every((side) => typeof side === "number" && Number.isFinite(side) && side >= 0));
  return ok && raw[0][0] > 0 && raw[0][1] > 0 ? (raw as BattleCourse) : undefined;
};

/** How the fight stands at `nowMs`; undefined when nothing is known of how it goes. */
export const fightLookAt = (fight: WatchedFight, nowMs: number): FightLook | undefined => {
  const from = fight.startsAt ?? fight.endsAt - COMBAT_LOCK_MS;
  const gone = Math.min(1, Math.max(0, (nowMs - from) / Math.max(1, fight.endsAt - SETTLE_MS - from)));
  const { course } = fight;
  const first = course?.[0];
  if (course && first) {
    // Between two rounds the bars move: a short battle's two or three rounds stood still for seconds at a time.
    const at = gone * (course.length - 1);
    const before = course[Math.floor(at)] ?? first;
    const after = course[Math.ceil(at)] ?? before;
    const part = at - Math.floor(at);
    const mine = before[0] + (after[0] - before[0]) * part;
    const theirs = before[1] + (after[1] - before[1]) * part;
    return { mine, theirs, mineShare: mine / first[0], theirsShare: theirs / first[1] };
  }
  if (fight.won === undefined) return undefined;
  const start = Math.min(0.8, Math.max(0.2, fight.odds ?? 0.5));
  const end = fight.won ? LINE_WON : LINE_LOST;
  // The swing is the same each time for one tile, and dies out as the line nears its end.
  const swing = SWING * Math.sin(gone * 11 + fight.x * 7 + fight.y * 13) * Math.sin(gone * Math.PI);
  return { line: Math.min(LINE_WON, Math.max(LINE_LOST, start + (end - start) * gone ** 2 + swing)) };
};

/**
 * The bars' markup, with who has the upper hand beside a bar without numbers: at 84% next to "Odds 75%" it read as the
 * odds (six-player playtest round 19, pt-oldphone);
 * drawFightLook fills them, so a tick never rebuilds the button under a finger.
 */
export const fightLookHtml = (look: FightLook | undefined): string => {
  if (!look) return "";
  if ("line" in look) return `<span class="battle-fight is-line"><span class="battle-fight-count"><b data-battle-standing></b></span><span class="battle-fight-mine" aria-hidden="true"><i></i></span></span>`;
  return `<span class="battle-fight"><span class="battle-fight-count">Yours <b data-battle-mine></b></span><span class="battle-fight-mine" aria-hidden="true"><i></i></span><span class="battle-fight-theirs" aria-hidden="true"><i></i></span><span class="battle-fight-count"><b data-battle-theirs></b> theirs</span></span>`;
};

/** Who has the upper hand, in a word: bars alone left "how is it going?" unanswered (owner 2027-01-01). */
export const fightStanding = (look: FightLook): "Winning" | "Even" | "Losing" => {
  const lead = "line" in look ? look.line - 0.5 : look.mineShare - look.theirsShare;
  return lead > EVEN_LEAD ? "Winning" : lead < -EVEN_LEAD ? "Losing" : "Even";
};

/** The fight for a panel that is rewritten as it ticks: the same bars with their widths, marked for the in-place sync. */
export const fightPanelHtml = (look: FightLook): string => {
  const bar = (side: "mine" | "theirs", share: number): string =>
    `<span class="battle-fight-${side}" aria-hidden="true"><i data-v2-progress-live="fill" style="width:${Math.round(Math.min(1, Math.max(0, share)) * 100)}%"></i></span>`;
  const count = (label: string, strength: number): string => `<span class="battle-fight-count">${label} <b data-v2-progress-live="strength">${Math.round(strength)}</b></span>`;
  const standing = `<strong class="battle-fight-standing" data-v2-progress-live="standing">${fightStanding(look)}</strong>`;
  return "line" in look
    ? `${standing}<span class="battle-fight is-line">${bar("mine", look.line)}</span>`
    : `${standing}<span class="battle-fight">${count("Yours", look.mine)}${bar("mine", look.mineShare)}${bar("theirs", look.theirsShare)}${count("Theirs", look.theirs)}</span>`;
};

const width = (host: Element, selector: string, share: number): void => {
  const bar = host.querySelector<HTMLElement>(`${selector} i`);
  if (bar) bar.style.width = `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`;
};

export const drawFightLook = (host: Element, look: FightLook | undefined): void => {
  if (!look) return;
  if ("line" in look) {
    width(host, ".battle-fight-mine", look.line);
    const standing = host.querySelector("[data-battle-standing]");
    if (standing) standing.textContent = fightStanding(look);
    return;
  }
  width(host, ".battle-fight-mine", look.mineShare);
  width(host, ".battle-fight-theirs", look.theirsShare);
  const mine = host.querySelector("[data-battle-mine]");
  const theirs = host.querySelector("[data-battle-theirs]");
  if (mine) mine.textContent = String(Math.round(look.mine));
  if (theirs) theirs.textContent = String(Math.round(look.theirs));
};
