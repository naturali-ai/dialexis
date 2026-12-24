import { describe, expect, test } from 'vitest';

import {
  allowedMoves,
  type Discussion,
  type Domain,
  play,
  replay,
  start,
  truthTable,
  turns,
} from '../src/index.js';

const side = {
  moves: ['assert' as const, 'ask' as const, 'attach_evidence' as const],
  anytime: ['object' as const, 'contest' as const, 'retract' as const],
};
const domain: Domain = {
  roles: {
    side,
    witness: { moves: [], anytime: ['answer', 'object'] },
    judge: { moves: [], anytime: ['rule', 'ask'] },
  },
  protocol: turns({
    phases: [{ name: 'hearing', order: ['side', 'side'], rounds: 2 }],
  }),
  evaluator: truthTable,
};
const participants = [
  { id: 'ana', role: 'side' },
  { id: 'bia', role: 'side' },
  { id: 'wit', role: 'witness' },
  { id: 'judge', role: 'judge' },
];

type Played = [participant: string, move: unknown];

const go = (moves: Played[], using = domain) => {
  let discussion = start({ domain: using, participants });
  for (const [participant, move] of moves) {
    const result = play({ domain: using, discussion, participant, move });
    if (!result.ok) throw new Error(result.error.message);
    discussion = result.discussion;
  }
  return discussion;
};
const refused = (
  from: Discussion,
  [participant, move]: Played,
  using = domain
) => {
  const result = play({ domain: using, discussion: from, participant, move });
  return result.ok ? 'accepted' : result.error.code;
};

const ask = (to = 'wit') => ({ type: 'ask', to, text: 'Did it rain?' });
const answer = { type: 'answer', target: 'q1', text: 'It did.' };
const object = { type: 'object', target: 'q1', reason: 'Leading' };
const rule = (verdict: string, target = 'q1') => ({
  type: 'rule',
  target,
  verdict,
});
const asked: Played = ['ana', ask()];

describe('a question', () => {
  test('holds the turn until it is answered, then gives it back', () => {
    const before = start({ domain, participants }).turn;
    const waiting = go([asked]);
    expect(waiting.turn.next).toEqual(['wit']);
    expect(waiting.paused).toEqual(before);
    const after = go([asked, ['wit', answer]]);
    expect(after.turn).toEqual(before);
    expect(after.paused).toBeNull();
    expect(after.graph.questions).toMatchObject([{ id: 'q1', answer: 'e1' }]);
    expect(after.graph.evidence).toMatchObject([
      { id: 'e1', author: 'wit', answers: 'q1', supports: [] },
    ]);
    // The same turn goes on to another question, and a pass ends it.
    expect(go([asked, ['wit', answer], asked]).graph.questions).toHaveLength(2);
    expect(
      go([asked, ['wit', answer], ['ana', { type: 'pass' }]]).turn.position
    ).toMatchObject({ slot: 1 });
  });

  test('its answer proves what it is attached to', () => {
    const { graph } = go([
      ['ana', { type: 'assert', claim: { text: 'It rained' } }],
      ['bia', { type: 'contest', targets: ['s1'] }],
      ['bia', ask()],
      ['wit', answer],
      [
        'bia',
        { type: 'attach_evidence', targets: ['s1'], evidence: { ref: 'e1' } },
      ],
    ]);
    const { statements } = domain.evaluator.evaluate(graph);
    expect(statements['s1']).toBe('supported');
  });

  test('from the judge does not cost anyone the turn', () => {
    const { turn } = go([
      ['ana', { type: 'pass' }],
      ['judge', ask()],
      ['wit', answer],
    ]);
    expect(turn.position).toMatchObject({ slot: 1 });
    expect(turn.next).toEqual(['ana', 'bia']);
  });

  test('taken back gives the turn back', () => {
    const { turn, paused } = go([
      asked,
      ['ana', { type: 'retract', target: 'q1' }],
    ]);
    expect(turn.next).toEqual(['ana', 'bia']);
    expect(paused).toBeNull();
  });

  test('without `to`, is a remark that spends the turn', () => {
    const { turn, graph } = go([['ana', { type: 'ask', text: 'Really?' }]]);
    expect(graph.questions).toEqual([]);
    expect(turn.position).toMatchObject({ slot: 1 });
  });
});

describe('an objection', () => {
  const objected: Played[] = [asked, ['bia', object]];

  test('waits for the judge', () => {
    const from = go(objected);
    expect(from.turn.next).toEqual(['judge']);
    expect(refused(from, ['wit', answer])).toBe('MOVE_NOT_ALLOWED');
  });

  test('overruled, the question has to be answered', () => {
    const from = go([...objected, ['judge', rule('accepted')]]);
    expect(from.turn.next).toEqual(['wit']);
    expect(refused(from, ['bia', object])).toBe('MOVE_NOT_ALLOWED');
    expect(refused(from, ['judge', rule('accepted')])).toBe('NOTHING_TO_DO');
    expect(refused(from, ['wit', answer])).toBe('accepted');
  });

  test('sustained, the question is struck and the turn goes on', () => {
    const from = go([...objected, ['judge', rule('rejected')]]);
    expect(from.turn.next).toEqual(['ana', 'bia']);
    expect(refused(from, ['wit', answer])).toBe('MOVE_NOT_ALLOWED');
    expect(refused(from, ['judge', rule('accepted')])).toBe('QUESTION_SETTLED');
    expect(refused(from, asked)).toBe('accepted');
  });

  test('is not needed for the judge to strike a question', () => {
    expect(go([asked, ['judge', rule('rejected')]]).turn.next).toEqual([
      'ana',
      'bia',
    ]);
  });

  test('is refused when nobody can rule on it', () => {
    const using = {
      ...domain,
      roles: { ...domain.roles, judge: { moves: [] } },
    };
    expect(refused(go([asked], using), ['bia', object], using)).toBe(
      'MOVE_NOT_ALLOWED'
    );
  });
});

test.each<[string, Played[], Played]>([
  ['QUESTION_PENDING', [asked], asked],
  ['QUESTION_PENDING', [asked], ['judge', ask()]],
  ['MOVE_NOT_ALLOWED', [], ['ana', ask('ana')]],
  ['MOVE_NOT_ALLOWED', [], ['ana', ask('bia')]],
  ['PARTICIPANT_UNKNOWN', [], ['ana', ask('rui')]],
  ['MOVE_NOT_ALLOWED', [], ['wit', answer]],
  ['MOVE_NOT_ALLOWED', [], ['bia', object]],
  ['MOVE_NOT_ALLOWED', [asked], ['ana', object]],
  ['MOVE_NOT_ALLOWED', [asked], ['bia', answer]],
  ['MOVE_NOT_ALLOWED', [asked], ['wit', { type: 'pass' }]],
  ['NOT_YOUR_TURN', [asked], ['ana', { type: 'pass' }]],
  ['NOTHING_TO_DO', [asked], ['judge', rule('open')]],
  ['NODE_NOT_FOUND', [asked], ['wit', { ...answer, target: 'q9' }]],
  ['NOT_THE_AUTHOR', [asked], ['bia', { type: 'retract', target: 'q1' }]],
  [
    'QUESTION_SETTLED',
    [asked, ['wit', answer]],
    ['ana', { type: 'retract', target: 'q1' }],
  ],
])('%s: after %j, %j', (code, moves, played) => {
  expect(refused(go(moves), played)).toBe(code);
});

test('offers answers and objections only when they fit', () => {
  const offers = (discussion: Discussion, participant: string) =>
    allowedMoves({ domain, discussion, participant });
  expect(offers(go([]), 'wit')).toEqual([]);
  expect(offers(go([]), 'bia')).not.toContain('object');
  const from = go([asked]);
  expect(offers(from, 'wit')).toEqual(['answer', 'object']);
  expect(offers(from, 'bia')).toEqual(['object', 'contest', 'retract']);
  expect(offers(from, 'ana')).toEqual(['contest', 'retract']);
});

test('an answer is owed with no moves left, and does not count', () => {
  const using: Domain = {
    ...domain,
    roles: {
      ...domain.roles,
      witness: { moves: [], anytime: ['answer', 'object'], max_moves: 0 },
      judge: { moves: [], anytime: ['rule'], max_moves: 0 },
    },
  };
  const { turn } = go(
    [asked, ['bia', object], ['judge', rule('accepted')], ['wit', answer]],
    using
  );
  expect(turn.next).toEqual(['ana', 'bia']);
});

test('replays in the middle of an objection', () => {
  const discussion = go([asked, ['bia', object]]);
  expect(replay({ domain, participants, events: discussion.events })).toEqual(
    discussion
  );
});
