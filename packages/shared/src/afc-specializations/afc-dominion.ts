import type { AfcSpecialization } from "./afc-specializations-types.js";

export const AFC_DOMINION = [
  {
    "id": "afc-dominion-1",
    "tier": 1,
    "branch": "dominion",
    "name": "Relay Fabrication Line",
    "description": "Relay Beacons cost one-third of the usual manpower and finish instantly, and your first ten Relays need no FOOD slot instead of five. The AFC supplies prefabricated relay assemblies to its field crews.",
    "mechanicalSummary": "Relays: −67% manpower | Instant | 10 FOOD-free instead of 5.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "relayBeaconBuildManpowerCostMult": 1 / 3,
      "relayBeaconInstantBuild": 1,
      "relayBeaconFreeFoodSlotBonus": 5
    }
  },
  {
    "id": "afc-dominion-2",
    "tier": 2,
    "branch": "dominion",
    "name": "Colonial Charter",
    "description": "Every town you garrison gets a free Incubation Engine: 50,000 people at once, then 10% faster growth. No Coin, manpower or Incubation Corps needed. It takes one of the town's open build plots, even the last, and its FOOD slot. Towns you already hold receive theirs when the charter is installed.",
    "mechanicalSummary": "Free Incubation Engine in every garrisoned town.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "colonialIncubationEngine": 1
    }
  },
  {
    "id": "afc-dominion-3",
    "tier": 3,
    "branch": "dominion",
    "name": "Orbital Drop Clearance",
    "description": "Call down one free AFC on any land you have explored, visible or fogged, never unexplored. It needs empty land with a clear 3×3 footprint and no rival land under it, and lands at once. The Court clears one more orbital delivery for the expedition.",
    "mechanicalSummary": "One free AFC, dropped on any explored land.",
    "category": "active",
    "requiresTechId": "",
    "effects": {
      "afcCallDownCharges": 1
    }
  },
  {
    "id": "afc-dominion-4",
    "tier": 4,
    "branch": "dominion",
    "name": "Expansion Doctrine",
    "description": "Expanding far from home costs half the usual extra manpower per tile, and garrisoning costs half the usual manpower. Prepared settlement packages let crews secure new ground quickly.",
    "mechanicalSummary": "Expand distance cost −50% | Garrison −50% manpower.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "expandDistanceCostMult": 0.5,
      "settleManpowerCostMult": 0.5
    }
  },
  {
    "id": "afc-dominion-5",
    "tier": 5,
    "branch": "dominion",
    "name": "Universal Fabrication Line",
    "description": "Buildings cost half the usual manpower and finish instantly. With Relay Fabrication Line, Relay Beacons cost one-sixth of the usual manpower. Shared assembly and dispatch systems stretch every work crew further.",
    "mechanicalSummary": "All buildings: −50% manpower | Instant construction.",
    "category": "ongoing",
    "requiresTechId": "",
    "effects": {
      "structureBuildManpowerCostMult": 0.5,
      "instantStructureBuild": 1
    }
  }
] as const satisfies readonly AfcSpecialization[];
