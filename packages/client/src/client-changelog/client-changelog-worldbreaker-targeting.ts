import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const WORLDBREAKER_TARGETING_ENTRY: ClientChangelogEntry = {
  createdAt: 1797670986753,
  introducedIn: "2026.12.19",
  title: "Worldbreaker Shot: clearer power, main button and target picker",
  why: "The Sovereign Siege Engine looked ready even without an Ambaric Transformer nearby, so the only sign you needed one was the refusal after you tried to fire. Worldbreaker Shot also sat as small text under the engine instead of being its main button, and the only way to aim was to hunt for a target on the map, where one tap fired straight away.",
  changes: [
    "A monument with no Ambaric Transformer within 30 tiles now shows its ability greyed out with \"Needs an Ambaric Transformer within 30 tiles\" before you try it. This covers the Worldbreaker Shot, Exchange Levy, Aegis Lock, Launch Satellite and Sky Dock Bombard. It used to name the wrong building (Aether Tower)",
    "A monument's ability is now the gold main button on its tile. When it can't be used, it stays there greyed out with the reason",
    "Aiming the Worldbreaker Shot starts on the best target in sight and frames it on the map. The card says what the crater would do (population lost, towns wiped out, buildings destroyed), and Prev / Next step through the 20 best targets",
    "Tapping a tile now picks it instead of firing at once. Press Fire, or tap the picked tile again, to shoot"
  ]
};
