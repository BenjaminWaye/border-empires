type TechAgeMeta = {
  name: string;
};

const TECH_AGE_BY_TIER: Record<number, TechAgeMeta> = {
  1: {
    name: "Founding Age"
  },
  2: {
    name: "Mechanical Age"
  },
  3: {
    name: "Industrial Age"
  },
  4: {
    name: "Aether Age"
  },
  5: {
    name: "Sky Age"
  },
  6: {
    name: "Astral Age"
  },
  7: {
    name: "Monument Age"
  }
};

export const techAgeMetaForTier = (tier: number): TechAgeMeta => TECH_AGE_BY_TIER[tier] ?? { name: `Tier ${tier}` };

