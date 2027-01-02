// The flag's line for attacks that wait on it for regiments (2026-12-29: the tracker showed regiments in training and
// nothing about the attack they were for).
export type WaitingAttack = { targetX: number; targetY: number; musterTileKey: string };

/** "Attacks (368, 163) when they arrive."; "" when nothing waits on `flag`. */
export const waitingAttackNote = (attacks: ReadonlyArray<WaitingAttack>, flag: { x: number; y: number }): string => {
  const waiting = attacks.filter((attack) => attack.musterTileKey === `${flag.x},${flag.y}`);
  const first = waiting[0];
  if (!first) return "";
  return `Attacks ${waiting.length === 1 ? `(${first.targetX}, ${first.targetY})` : `${waiting.length} tiles`} when they arrive.`;
};
