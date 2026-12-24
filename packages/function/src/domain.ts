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

/** A person, who is waited for; a model that makes no move passes. */
export const MODERATOR = 'moderator';

export const domain: Domain = {
  roles: {
    pro: { moves: [...DEBATE] },
    con: { moves: [...DEBATE] },
    moderator: { moves: [], anytime: ['rule', 'ask'] },
  },
  protocol: turns({
    phases: [
      { name: 'debate', order: ['pro', 'con'], rounds: 4 },
      // Whoever speaks last has an unanswered attack: a person settles it.
      { name: 'judgment', order: ['moderator'], rounds: 1 },
    ],
  }),
  evaluator: truthTable,
  require_definitions: true,
};
