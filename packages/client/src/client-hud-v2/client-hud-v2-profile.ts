// Player profile as a frame screen, like the Manifest or Ranks: a hero column
// (crest, name, standing with you, rank) beside this season's numbers and the
// career panels. It draws from the same cached data the legacy profile fetches
// (career stats, galactic holdings, public pacts), which keeps fetching while
// its own overlay stays hidden under the new HUD.

import { clientRegiments } from "../client-regiments/client-regiments-state.js";
import { profileCrestHtml, type ProfileCrestFields } from "./client-hud-v2-profile-crest.js";
import { profileCourtHtml, type ProfileCourt } from "./client-hud-v2-profile-court.js";
import { leaderboardScoreParts, type LeaderboardOverallEntry } from "@border-empires/game-domain";
import type { CareerStatsView, GalaxyHoldingsView, SocialPublicView, TruceBreakView } from "../client-player-profile/client-player-profile-types.js";
import { sectorOrSeasonLabel, specializationLabel, trophyIconHtml } from "../client-player-profile/client-player-profile-galaxy.js";
import { socialRemainingLabel } from "../client-panel-html/client-panel-html.js";
import { COMBAT_FOOTNOTE_HTML, combatPanelsHtml, combatStatCardsHtml, type ProfileCombat } from "./client-hud-v2-profile-combat.js";
import { coinPerDay, type AchievementsView, type CompassDirection, type HouseChargesPayload } from "@border-empires/shared";
import { NET_COIN_TITLE } from "./client-hud-v2-resource-bar.js";
import { MEET_THEM_HOW } from "./client-hud-v2-diplomacy.js";
import { houseChargesProfileSectionHtml } from "../client-house-charges/client-house-charges-profile.js";
import { houseChargeCollectionHtml, type HouseChargeCardView } from "../client-house-charges/client-house-charge-cards.js";
import { achievementsProfileSectionHtml } from "../client-achievements/client-achievements-html.js";
import type { PublicProfileShareView } from "../client-public-house/client-public-house-share-state.js";

type Loadable<T> = T | "loading" | undefined;

export type ProfileRelation = { kind: "self" } | { kind: "ally"; label?: string } | { kind: "truce"; endsAt: number } | { kind: "war" } | { kind: "none" };

export type ProfileInput = ProfileCrestFields & {
  id: string;
  name: string;
  color: string;
  relation: ProfileRelation;
  entry: LeaderboardOverallEntry | undefined;
  career: Loadable<CareerStatsView>;
  holdings: Loadable<GalaxyHoldingsView>;
  /** Your own pacts come from live state; anyone else's from their fetched public view. */
  pacts: Loadable<Pick<SocialPublicView, "allies" | "activeTruces" | "allianceFealty">>;
  truceBreaks: Loadable<TruceBreakView[]>;
  nameOf: (id: string) => string | undefined;
  nowMs: number;
  /** Your own Attack/Defense sources; only set on your own profile, so rivals' strength never shows. */
  combat?: ProfileCombat;
  /** Your own live net coin per minute (empireCoinIncome); only set on your own profile, which then matches the coin chip and Economy. */
  ownNetCoinPerMinute?: number;
  /** Your own House Charges (null before they are dealt); only set on your own profile, since charges are secret. */
  houseCharges?: HouseChargesPayload | null;
  /** Your own achievement badges; only set on your own profile. */
  achievements?: AchievementsView;
  /** Fulfilled charges from past Sector Contests, as trading cards; public on any profile. */
  chargeCards?: HouseChargeCardView[] | "loading" | undefined;
  /** Your own profile only: a guest must save first; otherwise Stop sharing shows only while a public link exists. */
  share?: "guest" | PublicProfileShareView;
  /** Your own profile only: the Count title you hold, or the way to claim it (client-hud-v2-profile-court.ts). */
  court?: ProfileCourt;
  /** Rivals only: a House you haven't met can't be offered a deal (deals need contact), so Diplomacy is shut. */
  notMet?: boolean;
  /** Rivals only: whether you've ever seen one of their tiles, so "Show on map" has somewhere to go. */
  mapFocus?: "seen" | "unseen";
  /** Rivals only: roughly which way a House that saw you first lies, as its envoy said. */
  direction?: CompassDirection | undefined;
};

const esc = (text: string): string =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const int = (value: number): string => Math.round(value).toLocaleString("en-US");

const relationHtml = (relation: ProfileRelation, nowMs: number): string => {
  switch (relation.kind) {
    case "self": return `<span class="v2p-rel v2p-rel-self">Your empire</span>`;
    case "ally": return `<span class="v2p-rel v2p-rel-ally">${esc(relation.label ?? "Ally")}</span>`;
    case "truce": return `<span class="v2p-rel v2p-rel-truce">Truce · ${socialRemainingLabel(relation.endsAt, nowMs)} left</span>`;
    case "war": return `<span class="v2p-rel v2p-rel-war">At war</span>`;
    default: return `<span class="v2p-rel">No pact</span>`;
  }
};

const shareHtml = (share: NonNullable<ProfileInput["share"]>): string => {
  if (share === "guest") return `<button type="button" class="v2p-action" data-v2-profile-save-to-share title="A saved account can share a public web page of your House">Save your empire to share</button>`;
  const busy = share.pending ? " disabled" : "";
  const start = `<button type="button" class="v2p-action" data-v2-profile-share${busy} title="Share a public web page of your House's contests, rating, charges and records">${share.pending === "share" ? "Making link…" : "Share profile"}</button>`;
  const stop = share.state === "on" || share.pending === "stop"
    ? `<button type="button" class="v2p-action" data-v2-profile-unshare${busy} title="Take your public House page down. The old link stops working">${share.pending === "stop" ? "Stopping…" : "Stop sharing"}</button>`
    : "";
  const note = share.note ? `<p class="v2p-share-note" role="status">${esc(share.note)}</p>` : "";
  const link = share.link ? `<a class="v2p-share-link" href="${esc(share.link)}" target="_blank" rel="noopener" data-v2-profile-share-link>${esc(share.link)}</a>` : "";
  return `${start}${stop}${note}${link}`;
};

const heroHtml = (input: ProfileInput): string => {
  const holdings = input.holdings !== "loading" ? input.holdings : undefined;
  const breaks = Array.isArray(input.truceBreaks) ? input.truceBreaks : [];
  const badges = [
    input.court === "count" ? profileCourtHtml("count") : "",
    holdings && holdings.planets.length > 0 ? `<span class="v2p-badge v2p-badge-duke">Duke · holds a planet</span>` : "",
    breaks.length > 0 ? `<span class="v2p-badge v2p-badge-oath">Oathbreaker ×${breaks.length}</span>` : ""
  ].join("");
  const rank = input.entry
    ? `<div class="v2p-rank"><b>#${input.entry.rank}</b><span>Rank</span></div>`
    : `<div class="v2p-rank"><b>—</b><span>Unranked</span></div>`;
  // Barbarians take no deals; a House you haven't met takes none yet.
  const diplomacy = input.relation.kind === "self" || input.id.startsWith("barbarian")
    ? ""
    : input.notMet
      ? `<button type="button" class="v2p-action" disabled data-v2-profile-not-met>Meet them first<span class="v2d-not-met-how" data-v2-dip-not-met-how>${MEET_THEM_HOW}</span></button>`
      : `<button type="button" class="v2p-action" data-v2-profile-diplomacy="${esc(input.id)}">Diplomacy ▸</button>`;
  const showOnMap = input.mapFocus === "seen"
    ? `<button type="button" class="v2p-action" data-v2-profile-show-map="${esc(input.id)}">Show on map</button>`
    : input.mapFocus === "unseen"
      // Not "Not discovered yet": a House you've only traded offers with is already "Met" in Diplomacy (first-15
      // playtest round 2). This only says none of its land is on your map.
      ? `<button type="button" class="v2p-action" disabled>${input.direction ? `Somewhere to the ${input.direction}` : "Land not on your map yet"}</button>`
      : "";
  // Your own profile only: makes (on first use) and shares the public web link (client-public-house-share.ts).
  const share = input.relation.kind === "self" ? shareHtml(input.share ?? { state: "unknown" }) : "";
  return `<aside class="v2p-hero">
    ${profileCrestHtml(input)}
    <h2 class="v2p-name">${esc(input.name)}</h2>
    ${relationHtml(input.relation, input.nowMs)}
    ${rank}
    ${badges ? `<div class="v2p-badges">${badges}</div>` : ""}
    ${diplomacy}
    ${showOnMap}
    ${input.court === "claim" ? profileCourtHtml("claim") : ""}
    ${share}
  </aside>`;
};

/**
 * Score with its parts (game-domain leaderboard-score.ts). Playtest 2026-11-27: the score fell 25 -> 24
 * after 19 captures. Captured frontier scores nothing until garrisoned, and the Empire Integrity it lowers
 * scales the coin part, so the card says where the score comes from.
 */
const scoreCardHtml = (entry: LeaderboardOverallEntry | undefined): string => {
  if (!entry) return `<div class="v2p-stat"><span>Score</span><b>—</b></div>`;
  const parts = leaderboardScoreParts(entry.tiles, entry.incomePerMinute, entry.techs);
  return `<div class="v2p-stat v2p-stat-score" data-v2-profile-score>
    <span>Score</span><b>${int(entry.score)}</b>
    <small class="v2p-score-parts">Tiles ${int(parts.tiles)} · Coin ${parts.coin.toFixed(1)} · Manifests ${int(parts.manifests)}</small>
    <small class="v2p-score-parts">Frontier scores once garrisoned</small>
  </div>`;
};

const statsHtml = (entry: LeaderboardOverallEntry | undefined, combat: ProfileCombat | undefined, ownNet: number | undefined): string => {
  const card = (label: string, value: string, title = ""): string => `<div class="v2p-stat"${title ? ` title="${title}"` : ""}><span>${label}</span><b>${value}</b></div>`;
  const v = (fn: (e: LeaderboardOverallEntry) => string): string => (entry ? fn(entry) : "—");
  // Yours is the live net figure the coin chip and Economy show (the leaderboard's is a
  // periodic gross snapshot, which read 38 beside their 23.6); a rival's is that gross figure, labelled so.
  const coin = ownNet !== undefined
    ? card("Net coin / day", coinPerDay(ownNet).toFixed(1), NET_COIN_TITLE)
    : card("Gross coin / day", v((e) => coinPerDay(e.incomePerMinute).toFixed(1)), "Coin income per day before upkeep");
  return `<div class="v2p-stats${combat ? " v2p-stats-combat" : ""}">
    ${scoreCardHtml(entry)}
    ${card("Garrisoned tiles", v((e) => int(e.tiles)))}
    ${coin}
    ${card("Manifests", v((e) => int(e.techs)))}
    ${card("Manpower cap", v((e) => int(e.manpowerCap)))}
    ${clientRegiments() ? card("Regiments", v((e) => int(e.regiments ?? 0)), "Trained regiments, not counting those inside forts") : ""}
    ${combat ? combatStatCardsHtml(combat) : ""}
  </div>`;
};

const panel = (title: string, body: string): string =>
  `<section class="v2p-panel"><h3>${title}</h3>${body}</section>`;

const rows = (items: ReadonlyArray<[string, string]>): string =>
  `<dl class="v2p-rows">${items.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

const pending = (value: Loadable<unknown>): string | undefined =>
  value === "loading" ? `<p class="v2p-none">Loading…</p>` : value === undefined ? `<p class="v2p-none">—</p>` : undefined;

const signed = (value: number): string => (value > 0 ? `+${int(value)}` : value < 0 ? `−${int(-value)}` : "±0");

const ratingLabel = (career: CareerStatsView): string =>
  career.rating === null ? "—" : `${int(career.rating)}${career.lastRatingDelta !== null ? ` (${signed(career.lastRatingDelta)})` : ""}`;

// Mirrors apps/simulation/src/season-elo/season-elo.ts (start 1200, K=32, averaged over opponents).
const RATING_START = 1_200;
const RATING_HELP_HTML = `<details class="v2p-help" data-v2-open="rating"><summary><span class="v2p-help-q" aria-hidden="true">?</span>How rating works</summary><div class="v2p-help-body">
  <p>Updated when a Sector Contest ends, from your final rank.</p>
  <p>You beat every empire ranked below you and lose to every empire above. Beating higher-rated empires gains more; losing to lower-rated ones costs more.</p>
  <p>Everyone starts at 1,200. One Sector Contest moves a rating at most 32 points.</p>
</div></details>`;

const careerHtml = (career: Loadable<CareerStatsView>): string =>
  panel("Career", pending(career) ?? (typeof career === "object" ? rows([
    ["Rating", ratingLabel(career)],
    ["Vs. starting 1,200", career.rating !== null ? signed(career.rating - RATING_START) : "—"],
    ["Peak rating", career.peakRating !== null ? int(career.peakRating) : "—"],
    ["Sector Contests", int(career.seasonsPlayed)],
    ["Best finish", career.bestRank !== null ? `#${career.bestRank}` : "—"],
    ["Peak score", career.peakScore !== null ? int(career.peakScore) : "—"],
    ["Peak tiles", career.peakTiles !== null ? int(career.peakTiles) : "—"]
  ]) + RATING_HELP_HTML : ""));

const trophiesHtml = (holdings: Loadable<GalaxyHoldingsView>): string => {
  const wait = pending(holdings);
  if (wait || typeof holdings !== "object") return panel("Trophies", wait ?? "");
  const trophies = holdings.trophyCase ?? [];
  return panel("Trophies", trophies.length === 0
    ? `<p class="v2p-none">No Sector Contest wins yet</p>`
    : `<ul class="v2p-list">${trophies.map((t) => `<li><span class="v2p-icon" aria-hidden="true">${trophyIconHtml(t.objectiveId)}</span>${esc(t.objectiveName)}<b>×${t.count}</b></li>`).join("")}</ul>`);
};

const holdingsHtml = (holdings: Loadable<GalaxyHoldingsView>): string => {
  const wait = pending(holdings);
  if (wait || typeof holdings !== "object") return panel("Galactic holdings", wait ?? "");
  const items = [
    ...holdings.planets.map((p) => `<li>${p.planetName ? esc(p.planetName) : "Unnamed planet"}<span>${esc(p.objectiveName)} · ${esc(sectorOrSeasonLabel(p))}</span></li>`),
    ...holdings.outposts.map((o) => `<li>Outpost<span>${esc(specializationLabel(o.specialization))} · ${esc(sectorOrSeasonLabel(o))}</span></li>`)
  ];
  return panel("Galactic holdings", items.length === 0 ? `<p class="v2p-none">None</p>` : `<ul class="v2p-list">${items.join("")}</ul>`);
};

const pactsHtml = (input: ProfileInput): string => {
  const pacts = input.pacts;
  const wait = pending(pacts);
  if (wait || typeof pacts !== "object") return panel("Pacts", wait ?? "");
  // Relative to the profile's House: its liege, a House sworn to it, or a legacy bond not yet given a liege.
  const tag = (id: string): string => {
    const liege = pacts.allianceFealty?.[id]?.liegePlayerId;
    return liege === id ? "Liege" : liege ? "Sworn" : "Oath";
  };
  const allies = pacts.allies.map((id) => `<li><span class="v2p-tag v2p-tag-ally">${tag(id)}</span>${esc(input.nameOf(id) ?? "Empire")}</li>`);
  const truces = pacts.activeTruces.map((t) => `<li><span class="v2p-tag v2p-tag-truce">Truce</span>${esc(t.otherPlayerName)}<span>${socialRemainingLabel(t.endsAt, input.nowMs)} left</span></li>`);
  const items = [...allies, ...truces];
  return panel("Pacts", items.length === 0 ? `<p class="v2p-none">None</p>` : `<ul class="v2p-list">${items.join("")}</ul>`);
};

const breaksHtml = (breaks: Loadable<TruceBreakView[]>): string => {
  if (!Array.isArray(breaks) || breaks.length === 0) return "";
  return panel("Broken truces", `<ul class="v2p-list">${breaks.map((b) => `<li class="v2p-warn">${esc(b.targetPlayerName)}</li>`).join("")}</ul>`);
};

export const profileHtml = (input: ProfileInput): string =>
  `<div class="v2p" data-v2-scroll="profile-page">${heroHtml(input)}<div class="v2p-main" data-v2-scroll="profile">
    ${input.houseCharges !== undefined ? `<div class="v2p-grid">${houseChargesProfileSectionHtml(input.houseCharges, input.nowMs)}</div>` : ""}
    <h3 class="v2p-h">This Sector Contest</h3>
    ${statsHtml(input.entry, input.combat, input.ownNetCoinPerMinute)}
    ${achievementsProfileSectionHtml(input.achievements)}
    ${input.combat ? `<div class="v2p-grid">${combatPanelsHtml(input.combat)}</div>${COMBAT_FOOTNOTE_HTML}` : ""}
    <div class="v2p-grid">${careerHtml(input.career)}${trophiesHtml(input.holdings)}${holdingsHtml(input.holdings)}${pactsHtml(input)}${breaksHtml(input.truceBreaks)}</div>
    <h3 class="v2p-h">Charge Cards</h3>
    ${houseChargeCollectionHtml(input.chargeCards, input.relation.kind === "self")}
  </div></div>`;

/** Which way the profile screen should move this frame: open for a newly picked player, close once it was dismissed. */
export const profileScreenStep = (activeProfileId: string | undefined, screenId: string | null): "open" | "close" | "stay" => {
  if (activeProfileId && screenId !== "profile") return "open";
  if (!activeProfileId && screenId === "profile") return "close";
  return "stay";
};

/** Whether a press on your crest should close the profile screen: it's open on your own profile, like a lit bubble. */
export const crestClosesProfile = (activeProfileId: string | undefined, me: string | undefined, screenId: string | null): boolean =>
  screenId === "profile" && Boolean(me) && activeProfileId === me;
