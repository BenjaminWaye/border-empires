// What a Train press did, next to the button. The order went to the server and the screen said nothing (owner
// 2027-01-01: "Nothing happens when I press train in town"): the press is confirmed at once, then the home's training
// shows with its time left, also once the home is full and can take no more.
import { regimentIsQueued, regimentsAtTown } from "@border-empires/shared";
import { clientRegiments } from "./client-regiments-state.js";
import { regimentTimeLeft } from "./client-regiments-time.js";

/** How long the button says the order went. */
export const TRAIN_PRESS_FLASH_MS = 1_600;

let lastPress: { homeKey: string; at: number } | undefined;

export const noteTrainPress = (homeKey: string, nowMs = Date.now()): void => {
  lastPress = { homeKey, at: nowMs };
};

export const trainJustPressed = (homeKey: string, nowMs = Date.now()): boolean =>
  lastPress?.homeKey === homeKey && nowMs - lastPress.at < TRAIN_PRESS_FLASH_MS;

/** "Training · ready in 51s · 2 queued"; "" while nothing trains at that town, AFC or fort. */
export const trainingNowText = (homeKey: string, nowMs = Date.now()): string => {
  const store = clientRegiments();
  const [x, y] = homeKey.split(",").map(Number);
  if (!store || x === undefined || y === undefined) return "";
  const here = regimentsAtTown(store.regiments, x, y);
  const training = here.filter((regiment) => regiment.status === "TRAINING");
  if (training.length === 0) return "";
  const serverNow = nowMs + store.clockOffsetMs;
  const next = Math.min(...training.map((regiment) => regiment.readyAt ?? serverNow));
  const queued = training.filter((regiment) => regimentIsQueued(regiment, here)).length;
  return `Training · ready in ${regimentTimeLeft(next - serverNow)}${queued > 0 ? ` · ${queued} queued` : ""}`;
};
