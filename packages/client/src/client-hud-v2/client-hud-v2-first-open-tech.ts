// The Manifest to commission first on the way to one that needs others. The town screen's gold "Research Census Office"
// opened a locked page needing two more, and players had to trace the lines back (fast playtest run 12, pt-oldphone;
// run 11, pt-techtree).
import type { TechInfo } from "../client-types.js";

/** `of`: how many are still to commission, the goal included. */
export type FirstOpenTech = { techId: string; techName: string; of: number };

export const firstOpenTech = (goalId: string, owned: readonly string[], catalog: readonly Pick<TechInfo, "id" | "name" | "tier" | "prereqIds">[]): FirstOpenTech | undefined => {
  const byId = new Map(catalog.map((tech) => [tech.id, tech]));
  const have = new Set(owned);
  const missing = new Set<string>();
  const queue = [goalId];
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (have.has(id) || missing.has(id) || !byId.has(id)) continue;
    missing.add(id);
    queue.push(...(byId.get(id)?.prereqIds ?? []));
  }
  const first = [...missing].map((id) => byId.get(id)!)
    .filter((tech) => (tech.prereqIds ?? []).every((id) => have.has(id)))
    .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))[0];
  return first && { techId: first.id, techName: first.name, of: missing.size };
};
