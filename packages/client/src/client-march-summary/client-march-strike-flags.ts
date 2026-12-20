// Which flag sent each MARCH strike, by commandId. The server's commandId names the target tile, not the flag
// (territory-automation-command-id.ts), and COMBAT_RESULT carries no flag. The flag comes on the strike's start:
// ACTION_ACCEPTED (an EXPAND's only start message) and COMBAT_START (an ATTACK) carry musterOrigin whenever the
// step has travel time (runtime-frontier-command.ts stamps the flag as musterSourceX/Y). A step with no travel time
// launches from the flag tile itself, so its origin names the flag (musterReportFlagKey).
// Kept per state object (a new session starts empty), bounded, and each entry is taken once by its result.

/** The server's commandId prefix for MARCH-mode steps (runtime-muster-march.ts). ADVANCE flags' approach steps use it too. */
const MARCH_STRIKE_PREFIX = "territory-auto:muster-march:";
const MAX_TRACKED = 256;
const flagsByState = new WeakMap<object, Map<string, string>>();

export const isMarchStrikeCommandId = (commandId: unknown): commandId is string =>
  typeof commandId === "string" && commandId.startsWith(MARCH_STRIKE_PREFIX);

const point = (value: unknown): { x: number; y: number } | undefined => {
  if (!value || typeof value !== "object" || !("x" in value) || !("y" in value)) return undefined;
  return typeof value.x === "number" && typeof value.y === "number" ? { x: value.x, y: value.y } : undefined;
};

/** Remembers the flag a MARCH strike's start message names (ACTION_ACCEPTED or COMBAT_START). */
export const trackMarchStrikeStart = (state: object, msg: Record<string, unknown>): void => {
  if (!isMarchStrikeCommandId(msg.commandId)) return;
  const flag = point(msg.musterOrigin);
  if (!flag) return;
  let flags = flagsByState.get(state);
  if (!flags) flagsByState.set(state, (flags = new Map()));
  flags.set(msg.commandId, `${flag.x},${flag.y}`);
  while (flags.size > MAX_TRACKED) {
    const oldest = flags.keys().next().value;
    if (oldest === undefined) break;
    flags.delete(oldest);
  }
};

/** The flag a strike's start named, once: the entry is dropped as its result arrives. */
export const takeMarchStrikeFlag = (state: object, commandId: string): string | undefined => {
  const flags = flagsByState.get(state);
  const flagKey = flags?.get(commandId);
  if (flagKey !== undefined) flags?.delete(commandId);
  return flagKey;
};
