import type { AfcSpecialization } from "./afc-specializations-types.js";

export const AFC_CHANCERY = [
  {
    "id": "afc-chancery-1",
    "tier": 1,
    "branch": "chancery",
    "name": "Envoy Accreditation",
    "description": "Earn 20% more Coin for every House you hold an active truce or oath of fealty with, without limit. Court-imposed truces qualify. Accredited envoys turn standing agreements into trade credit.",
    "mechanicalSummary": "+20% Coin per House with an active truce or oath of fealty.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "truceIncomeShare": 0.2
    }
  },
  {
    "id": "afc-chancery-2",
    "tier": 2,
    "branch": "chancery",
    "name": "Diplomatic Corps",
    "description": "AI empires start 15 opinion points warmer towards you, and truces you buy from them cost half as much. A permanent diplomatic staff smooths every negotiation.",
    "mechanicalSummary": "AI opinion +15 | Truces you buy −50% Coin.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "aiOpinionBonus": 15,
      "truceCostMult": 0.5
    }
  },
  {
    "id": "afc-chancery-3",
    "tier": 3,
    "branch": "chancery",
    "name": "Sworn Levies",
    "description": "Each House bound to you by fealty, liege or sworn, raises your manpower capacity and regeneration by 15%, counting up to three. Those Houses send ancillary contingents to serve under your command.",
    "mechanicalSummary": "+15% manpower cap and regeneration per House bound to you by fealty (max +45%).",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "alliedLevyShare": 0.15
    }
  },
  {
    "id": "afc-chancery-4",
    "tier": 4,
    "branch": "chancery",
    "name": "Court Armistice Mandate",
    "description": "Impose a truce that neither side can refuse or break for 12 hours. Your mandate recharges after 48 hours; attacks already in flight finish normally. With Envoy Accreditation the armistice qualifies for the Coin bonus.",
    "mechanicalSummary": "Force a 12h truce | 48h cooldown.",
    "category": "active",
    "requiresTechId": "",
    "effects": {
      "forcedTruceDurationMs": 43200000,
      "forcedTruceCooldownMs": 172800000
    }
  },
  {
    "id": "afc-chancery-5",
    "tier": 5,
    "branch": "chancery",
    "name": "Suzerainty Recognition",
    "description": "Your land contributes 100% more to your realm’s diplomatic victory total. The realm’s top liege, the House sworn to no one in it, is the sole winner; a realm with no single top liege has no leader. Court recognition increases your claims’ standing.",
    "mechanicalSummary": "+100% territory weight for diplomatic victory.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "diplomaticTerritoryWeightMult": 2
    }
  }
] as const satisfies readonly AfcSpecialization[];
