import {
  type Domain,
  type Participant,
  truthTable,
  turns,
} from '@naturali/dialexis';

/** One participant per role, so a tool that pins the role pins who speaks. */
export const participants: Participant[] = [
  { id: 'pro', role: 'pro' },
  { id: 'con', role: 'con' },
  { id: 'moderator', role: 'moderator' },
];

const DEBATE = [
  'assert',
  'attack',
  'defend',
  'retract',
  'reformulate',
] as const;

export const domain: Domain = {
  roles: {
    pro: { moves: [...DEBATE] },
    con: { moves: [...DEBATE] },
    moderator: { moves: [], anytime: ['rule', 'ask'] },
  },
  protocol: turns({
    phases: [{ name: 'debate', order: ['pro', 'con'], rounds: 4 }],
  }),
  evaluator: truthTable,
};
