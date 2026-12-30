// A flag you just raised stands empty until you call or train regiments for it, and its panel had closed. Six-player
// playtest 2026-12-29 (pt-techtree): one flag raised, never a regiment on it. So its panel opens again once it stands,
// with Train and Call in it, unless you have moved on to another tile or screen.
import type { ClientState } from "../client-state/client-state.js";
import type { Tile } from "../client-types.js";
import { flagsFillFromRegimentsOnly } from "./client-regiments-flag-note.js";

const screenOpen = (): boolean => typeof document !== "undefined" && document.body.classList.contains("hud-v2-screen-open");

export const opensNewFlag = (state: Pick<ClientState, "selected" | "tileActionMenu">, flag: Pick<Tile, "x" | "y" | "muster">): boolean =>
  flagsFillFromRegimentsOnly() &&
  (flag.muster?.regiments?.length ?? 0) === 0 &&
  !state.tileActionMenu.visible &&
  state.selected?.x === flag.x && state.selected.y === flag.y &&
  !screenOpen();
