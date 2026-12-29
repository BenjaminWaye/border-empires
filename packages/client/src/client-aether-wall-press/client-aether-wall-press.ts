// The Aether Wall button in a tile's menu. On a border tile with one way to face, it casts at once; everywhere else
// it lights up the border tiles a wall can start from, so the player picks one (the Godot client's arm_wall).
import type { ClientState } from "../client-state/client-state.js";

type Direction = ClientState["aetherWallTargeting"]["direction"];

export type AetherWallPressDeps = {
  directions: readonly Direction[];
  lengthFor: (direction: Direction) => 1 | 2 | 3 | undefined;
  cast: (direction: Direction, length: 1 | 2 | 3) => void;
  /** Arms the pick, or says that no border tile in view can take a wall. */
  arm: () => void;
};

export const pressAetherWall = (deps: AetherWallPressDeps): void => {
  const only = deps.directions.length === 1 ? deps.directions[0] : undefined;
  const length = only === undefined ? undefined : deps.lengthFor(only);
  if (only !== undefined && length !== undefined) deps.cast(only, length);
  else deps.arm();
};
