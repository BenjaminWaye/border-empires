// Dumps the social and meta tables the Godot client shows (House crests,
// cosmetics, achievements, discovery tips, envoy lines, the client changelog)
// into data/social.json and data/changelog.json. The web client imports these
// tables directly; no server message carries them.
//
// Run from the repo root:
//   apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-social.mts
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { COSMETIC_CATALOG as COSMETICS } from "../../../packages/shared/src/cosmetics/cosmetics.js";
import { ACHIEVEMENTS } from "../../../packages/shared/src/achievements/achievements.js";
import { CREST_GLYPHS } from "../../../packages/client/src/client-house-crest/client-house-crest-art.js";
import { AI_ENVOY_LINES } from "../../../packages/client/src/client-ai-envoy/client-ai-envoy-copy.js";
import { DISCOVERY_TIPS } from "../../../packages/client/src/client-discovery-tips/client-discovery-tips.js";
import { CLIENT_CHANGELOG_ENTRIES } from "../../../packages/client/src/client-changelog/client-changelog-data.js";

const here = dirname(fileURLToPath(import.meta.url));
const social = {
  cosmetics: COSMETICS,
  crests: CREST_GLYPHS,
  achievements: ACHIEVEMENTS.map(({ id, name, goal, target, progressSuffix, gate }: any) => ({ id, name, goal, target, progressSuffix, gate })),
  envoyLines: AI_ENVOY_LINES,
  tips: DISCOVERY_TIPS
};
writeFileSync(join(here, "../data/social.json"), JSON.stringify(social, null, 1));
writeFileSync(join(here, "../data/changelog.json"), JSON.stringify([...CLIENT_CHANGELOG_ENTRIES].sort((a, b) => b.createdAt - a.createdAt), null, 1));
console.log("cosmetics", Object.keys(COSMETICS).length ?? COSMETICS.length, "tips", Object.keys(DISCOVERY_TIPS).length, "changelog", CLIENT_CHANGELOG_ENTRIES.length);
