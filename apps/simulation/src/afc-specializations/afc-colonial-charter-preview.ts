// What Colonial Charter (AFC Dominion II) costs in FOOD slots, said before the permanent choice (fast playtest run 11,
// pt-grandparent). The rule per town, never a count: previews are only worked out at login and on a Manifest or upgrade,
// so a count promised 1 engine to a player whose second town had just grown, and 2 came (run 12, pt-oldphone).
import { structureSlotRequirements } from "@border-empires/shared";

const FOOD_PER_ENGINE = structureSlotRequirements("INCUBATION_ENGINE").find(({ resource }) => resource === "FOOD")?.count ?? 0;

export const COLONIAL_CHARTER_PREVIEW = `Each garrisoned town with an open plot and no Incubation Engine gets one, once. New towns too. Each takes ${FOOD_PER_ENGINE} FOOD ${FOOD_PER_ENGINE === 1 ? "slot" : "slots"}.`;
