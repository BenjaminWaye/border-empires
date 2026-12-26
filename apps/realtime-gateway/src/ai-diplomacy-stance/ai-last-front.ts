// Whether a truce would close a boxed-in AI's last open front.
//
// An AI with no land left to claim only grows by taking a rival's. Truces
// rolled over between such AIs until every border was at peace and nobody
// grew (staging, 2026-12-23; docs/ai-conquest-plan.md). So the AI keeps one
// rival it can attack: a truce with the last of them is priced like one with
// a House it is beating, and it doesn't go asking for it. An AI being overrun
// (ai-war-outlook.ts SUE_FOR_PEACE) still sues, and the tutorial's welcome
// truce still applies. Nothing here looks at whether the rival is human.
import { WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

/** OPEN: room to grow, or unknown. BOXED_IN: other rivals are still open to attack. LAST_FRONT: this rival is the only one. */
export type AiFrontState = "OPEN" | "BOXED_IN" | "LAST_FRONT";

type Tile = { x: number; y: number; ownerId?: string | undefined };

const key = (x: number, y: number): string => `${wrapX(x, WORLD_WIDTH)},${wrapY(y, WORLD_HEIGHT)}`;

/**
 * Which Houses touch the AI's land (8 neighbours, as attacks step): the rival
 * being weighed, and any other one the AI isn't at peace with. Land only: a
 * rival across a dock link isn't seen from the snapshot.
 */
export const openFronts = (tiles: readonly Tile[], aiId: string, rivalId: string, atPeaceWith: (playerId: string) => boolean): { rival: boolean; another: boolean } => {
  const ownerByKey = new Map<string, string>();
  for (const tile of tiles) if (tile.ownerId) ownerByKey.set(key(tile.x, tile.y), tile.ownerId);
  const closed = new Set([aiId]);
  let rival = false;
  let another = false;
  for (const tile of tiles) {
    if (tile.ownerId !== aiId) continue;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const owner = ownerByKey.get(key(tile.x + dx, tile.y + dy));
        if (!owner || closed.has(owner)) continue;
        closed.add(owner);
        if (owner === rivalId) rival = true;
        else if (!owner.startsWith("barbarian-") && !atPeaceWith(owner)) another = true;
        if (rival && another) return { rival, another };
      }
    }
  }
  return { rival, another };
};

export const aiFrontState = (input: {
  tiles: readonly Tile[];
  aiPlayerId: string;
  requesterId: string;
  /** hasOtherExpansionInTiles: only a definite false is boxed in. */
  hasOtherExpansion: boolean | undefined;
  /** Whether the AI is allied or truced with a House; undefined = unknown, so no front is called the last. */
  atPeaceWith: ((playerId: string) => boolean) | undefined;
}): AiFrontState => {
  if (input.hasOtherExpansion !== false) return "OPEN";
  if (!input.atPeaceWith) return "BOXED_IN";
  const fronts = openFronts(input.tiles, input.aiPlayerId, input.requesterId, input.atPeaceWith);
  return fronts.rival && !fronts.another ? "LAST_FRONT" : "BOXED_IN";
};

/** Who the AI can't attack: its bond of fealty and its running truces. */
export const atPeaceLookup = (social: { allies: readonly string[]; activeTruces: readonly { otherPlayerId: string }[] }): ((playerId: string) => boolean) => {
  const peaceful = new Set([...social.allies, ...social.activeTruces.map((truce) => truce.otherPlayerId)]);
  return (playerId) => peaceful.has(playerId);
};
