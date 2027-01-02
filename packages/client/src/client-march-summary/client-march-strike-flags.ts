// What each MARCH strike's start message told us, by commandId: the flag that sent it, when it is due and what
// stood on its target. The server's commandId names the target tile, not the flag (territory-automation-command-id.ts),
// and COMBAT_RESULT carries no flag. The flag comes on the strike's start: ACTION_ACCEPTED (an EXPAND's only start
// message) and COMBAT_START (an ATTACK) carry musterOrigin whenever the step has travel time
// (runtime-frontier-command.ts stamps the flag as musterSourceX/Y). A step with no travel time launches from the
// flag tile itself, so its origin names the flag (musterReportFlagKey).
// A claim of open ground that lands is answered with FRONTIER_RESULT, everything else with COMBAT_RESULT.
// Kept per state object (a new session starts empty), bounded, and each entry is taken once by its result.
import type { Tile } from "../client-types.js";

/** The server's commandId prefix for MARCH-mode steps (runtime-muster-march.ts). ADVANCE flags' approach steps use it too. */
const MARCH_STRIKE_PREFIX = "territory-auto:muster-march:";
const MAX_TRACKED = 256;
/** A strike due this soon counts as due: the start message's own delay makes its due time read late. */
const DUE_SOON_MS = 2_000;
/** Past this, the server dropped the strike and no result is coming. */
const OVERDUE_MS = 10_000;

export type MarchStrikeStart = {
  /** The flag the start named; undefined for a step with no travel time (then `launchKey` is the flag). */
  flagKey: string | undefined;
  launchKey: string | undefined;
  /** When its result is due, on this device's clock. */
  dueAt: number | undefined;
  /** The target tile as it stood at the start. */
  targetBefore: Tile | undefined;
  /** An ended march is waiting for this strike (or gave up on it), so no later march may count it. */
  claimed: boolean;
};
const startsByState = new WeakMap<object, Map<string, MarchStrikeStart>>();

export const isMarchStrikeCommandId = (commandId: unknown): commandId is string =>
  typeof commandId === "string" && commandId.startsWith(MARCH_STRIKE_PREFIX);

const pointKey = (value: unknown): string | undefined => {
  if (!value || typeof value !== "object" || !("x" in value) || !("y" in value)) return undefined;
  return typeof value.x === "number" && typeof value.y === "number" ? `${value.x},${value.y}` : undefined;
};

/** Remembers a MARCH strike's start message (ACTION_ACCEPTED or COMBAT_START). */
export const trackMarchStrikeStart = (
  state: { tiles?: ReadonlyMap<string, Tile> },
  msg: Record<string, unknown>,
  nowMs = Date.now()
): void => {
  if (!isMarchStrikeCommandId(msg.commandId)) return;
  const targetKey = pointKey(msg.target);
  let starts = startsByState.get(state);
  if (!starts) startsByState.set(state, (starts = new Map()));
  starts.set(msg.commandId, {
    flagKey: pointKey(msg.musterOrigin),
    launchKey: pointKey(msg.origin),
    dueAt: typeof msg.resolvesAt === "number" ? nowMs + msg.resolvesAt - (typeof msg.serverNow === "number" ? msg.serverNow : nowMs) : undefined,
    targetBefore: targetKey === undefined ? undefined : state.tiles?.get(targetKey),
    claimed: false
  });
  while (starts.size > MAX_TRACKED) {
    const oldest = starts.keys().next().value;
    if (oldest === undefined) break;
    starts.delete(oldest);
  }
};

/** What a strike's start said, once: the entry is dropped as its result arrives. */
export const takeMarchStrikeStart = (state: object, commandId: string): MarchStrikeStart | undefined => {
  const starts = startsByState.get(state);
  const start = starts?.get(commandId);
  if (start) starts?.delete(commandId);
  return start;
};

/** The flag moved onto a tile it won: its other strikes are its own still (client-march-follow.ts). */
export const moveMarchStrikeStarts = (state: object, fromKey: string, toKey: string): void => {
  for (const start of startsByState.get(state)?.values() ?? []) if ((start.flagKey ?? start.launchKey) === fromKey) start.flagKey = toKey;
};

export const forgetMarchStrikeStarts = (state: object): void => { startsByState.delete(state); };

/**
 * Claims, for a march that just ended, its flag's strikes that are due but have no result yet: the server has
 * fought them and the message is on its way. Each strike is claimed once.
 */
export const claimAwaitedMarchStrikes = (state: object, flagKey: string, nowMs: number): string[] => {
  const awaited = [...(startsByState.get(state) ?? [])]
    .filter(([, start]) =>
      !start.claimed && (start.flagKey ?? start.launchKey) === flagKey && start.dueAt !== undefined && start.dueAt <= nowMs + DUE_SOON_MS && start.dueAt >= nowMs - OVERDUE_MS);
  for (const [, start] of awaited) start.claimed = true;
  return awaited.map(([commandId]) => commandId);
};
