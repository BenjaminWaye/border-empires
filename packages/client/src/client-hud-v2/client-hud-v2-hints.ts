// One-line explanations for HUD v2 labels that playtesters could not decode (2026-11-18). Each one is shown
// as visible text at the top of what the element opens (hover titles don't exist on a phone, where most
// play happens); titles repeat them as a desktop extra. Keep each a short label-style line, true to the
// rules in docs/core-loop.md and docs/game-mechanics.md.

export const MANPOWER_HINT = "Expand, garrison, build, attack · refills every 4h";

export const DEV_SLOTS_HINT = "Garrisons and builds running at once";

export const INTEGRITY_HINT = "Compact garrisoned land · more coin and growth";

export const REACH_HINT = "Reach: where you can garrison and build";

export const HOUSE_CHARGES_HINT = "Secret goals near your landing · hold them at season end";

/** Line under each screen's title: what the screen is for. `profile` is your own profile (the crest). */
export const SCREEN_HINTS: Readonly<Record<string, string>> = {
  manifest: "Research · paid in coin",
  towns: "Food, growth and buildings",
  regiments: "Your armies · where they are",
  afc: "Your landing base · upgrades for coin",
  diplomacy: "Fealty and truces",
  ranks: "Victory race",
  chronicle: "What happened · game updates",
  profile: "Stats · House Charges"
};

/** Line at the top of each side panel a HUD element opens. */
export const PANEL_HINTS: Readonly<Record<string, string>> = {
  manpower: MANPOWER_HINT,
  defensibility: INTEGRITY_HINT
  // No line for House Charges: the cards explain themselves, with How charges work behind a "?" (owner 2026-11-20).
};

/** Desktop hover title per nav bubble: its label plus the screen's line. */
export const navHint = (open: string, label: string): string => {
  const hint = SCREEN_HINTS[open];
  return hint ? `${label}: ${hint}` : label;
};

export const CREST_HINT = "Profile · House Charges";
