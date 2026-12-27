import type { CommandEnvelope } from "@border-empires/sim-protocol";
import type { ScoutDroneRuntime } from "./scout-drone-runtime.js";

/** The runtime's EXPLORE, RECALL_SCOUT, SCOUT_REPORT_SEEN and SCOUT_CAMP_LEAD_DONE dispatch entries (runtime-command-dispatch.ts). A getter: the runtime's drones are a class field. */
export const scoutDroneCommandDispatchHandlers = (
  drones: () => Pick<ScoutDroneRuntime, "handleExplore" | "handleRecall" | "handleReportSeen" | "handleCampLeadDone">
): {
  handleExploreCommand: (command: CommandEnvelope) => void;
  handleRecallScoutCommand: (command: CommandEnvelope) => void;
  handleScoutReportSeenCommand: (command: CommandEnvelope) => void;
  handleScoutCampLeadDoneCommand: (command: CommandEnvelope) => void;
} => ({
  handleExploreCommand: (command) => drones().handleExplore(command),
  handleRecallScoutCommand: (command) => drones().handleRecall(command),
  handleScoutReportSeenCommand: (command) => drones().handleReportSeen(command),
  handleScoutCampLeadDoneCommand: (command) => drones().handleCampLeadDone(command)
});
