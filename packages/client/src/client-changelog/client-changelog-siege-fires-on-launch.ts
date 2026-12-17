import type { ClientChangelogEntry } from "./client-changelog-data.js";

export const SIEGE_FIRES_ON_LAUNCH_ENTRY: ClientChangelogEntry = {
  createdAt: 1797369580319,
  introducedIn: "2026.12.15",
  title: "Siege engines fire when you attack",
  why: "A Siege Battery, Siege Tower or Dread Tower in range sat still during your attack. It only fired when the result came in, and never on an undefended frontier tile. A plain flash on the target played in its place.",
  changes: [
    "Your siege engine in range now turns and fires its own shot the moment you launch an attack, including on frontier tiles. In 3D, a Siege or Dread Tower keeps aiming at the fight while it counts down.",
    "Attacks from your flags fire it too. So do rival engines firing at your tiles.",
    "The old flash on the target tile is gone: the engine's own shot replaces it."
  ]
};
