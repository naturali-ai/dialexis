import {
  type Discussion,
  type Domain,
  type MoveType,
  play,
  start,
  truthTable,
  turns,
} from '../src/index.js';

const EVERY: MoveType[] = [
  'assert',
  'attack',
  'defend',
  'retract',
  'reformulate',
  'formalize',
  'confirm',
  'attach_evidence',
  'contest',
  'ask',
];

/** Two debaters and a judge who act whenever they want. */
export const open: Domain = {
  roles: {
    debater: { moves: [], anytime: EVERY },
    judge: { moves: [], anytime: ['rule', 'ask', 'assign_burden'] },
  },
  protocol: turns({
    phases: [{ name: 'debate', order: ['debater'], rounds: 1 }],
  }),
  evaluator: truthTable,
};

export const people = [
  { id: 'ana', role: 'debater' },
  { id: 'bia', role: 'debater' },
  { id: 'judge', role: 'judge' },
];

/** Plays moves that must be accepted, and answers the last result. */
export const run = (
  moves: [participant: string, move: unknown][],
  args: { domain?: Domain; from?: Discussion } = {}
) => {
  const { domain = open } = args;
  let discussion = args.from ?? start({ domain, participants: people });
  let last;
  for (const [participant, move] of moves) {
    const result = play({ domain, discussion, participant, move });
    if (!result.ok) {
      throw new Error(`${result.error.code}: ${result.error.message}`);
    }
    discussion = result.discussion;
    last = result;
  }
  return last!;
};

export const refusal = (
  participant: string,
  move: unknown,
  args: { domain?: Domain; from?: Discussion } = {}
) => {
  const { domain = open } = args;
  const discussion = args.from ?? start({ domain, participants: people });
  const result = play({ domain, discussion, participant, move });
  if (result.ok) throw new Error('The move was accepted.');
  return result.error.code;
};

/** s1: ground is wet; s2: rain; s3: no roof; l1: s2 and s3 wet it; a1: all give s1. */
export const wet: [string, unknown] = [
  'ana',
  {
    type: 'assert',
    claim: { text: 'The ground is wet', formula: 'wet' },
    premises: [
      { text: 'It rained', formula: 'rain' },
      { text: 'There is no roof', formula: 'open_air' },
      {
        text: 'Rain wets the ground with no roof over it',
        formula: 'rain & open_air -> wet',
        law: 'Common experience',
      },
    ],
  },
];
