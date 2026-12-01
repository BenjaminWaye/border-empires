// The feed lines for an answered fealty offer (every alliance is fealty, owner
// 2026-11-29). The gateway words them from the offer's recorded liege, so
// the line names the side that was actually sworn. Declines keep the word
// "declined": the client picks the warn tone off it.
export type FealtyAnswerLines = { toProposer: string; toAnswerer: string };

export const fealtyAnswerLines = (input: {
  proposerName: string;
  answererName: string;
  /** The answering House is the liege (the proposer swore fealty to it). */
  answererIsLiege: boolean;
  accepted: boolean;
}): FealtyAnswerLines => {
  const { proposerName: proposer, answererName: answerer } = input;
  if (input.accepted) {
    return input.answererIsLiege
      ? { toProposer: `${answerer} accepted your fealty.`, toAnswerer: `You accepted ${proposer}'s fealty.` }
      : { toProposer: `${answerer} swore fealty to you.`, toAnswerer: `You swore fealty to ${proposer}.` };
  }
  return input.answererIsLiege
    ? { toProposer: `${answerer} declined your fealty.`, toAnswerer: `You declined ${proposer}'s fealty.` }
    : { toProposer: `${answerer} declined to swear fealty to you.`, toAnswerer: `You declined to swear fealty to ${proposer}.` };
};
