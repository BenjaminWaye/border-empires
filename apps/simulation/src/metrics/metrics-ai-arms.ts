// Fixed-size process counters for how AI Houses arm and pick their fights,
// appended to /metrics (same pattern as muster-fill-pause.ts). Monotonic. The
// flag-side counters live with their check in ai-attack-odds-runtime.ts.
import { renderAiAttackOddsPrometheusLines } from "../ai-attack-odds/ai-attack-odds-runtime.js";
import { renderPoorOddsMemoryPrometheusLines } from "../ai-attack-odds/poor-odds-memory.js";

let poorOddsTargets = 0;
let armsBuildNoSite = 0;
let reachStripClaims = 0;

/** Rival tiles one plan turned down because the House would most likely lose. */
export const countAiPoorOddsTargets = (count: number): void => {
  poorOddsTargets += count;
};
/** One plan wanted a Weapons Factory but no town had an open support tile. */
export const countAiArmsBuildNoSite = (): void => {
  armsBuildNoSite += 1;
};

/** An isolated House ordered a claim past its reach to find a rival (reach-strip-claim.ts). */
export const countAiReachStripClaim = (): void => {
  reachStripClaims += 1;
};

export const renderAiArmsPrometheusLines = (): string[] => [
  "# TYPE sim_ai_poor_odds_target_total counter",
  `sim_ai_poor_odds_target_total ${poorOddsTargets}`,
  "# TYPE sim_ai_arms_build_no_site_total counter",
  `sim_ai_arms_build_no_site_total ${armsBuildNoSite}`,
  "# TYPE sim_ai_reach_strip_claim_total counter",
  `sim_ai_reach_strip_claim_total ${reachStripClaims}`,
  ...renderAiAttackOddsPrometheusLines(),
  ...renderPoorOddsMemoryPrometheusLines()
];
