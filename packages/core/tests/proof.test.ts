import { describe, expect, test } from 'vitest';

import { pivots, truthTable, unproven } from '../src/index.js';
import { refusal, run, wet } from './helpers.js';

type Moves = [string, unknown][];

const contest = (...targets: string[]) => ({ type: 'contest', targets });
const prove = (...targets: string[]) => ({
  type: 'attach_evidence',
  targets,
  evidence: { text: 'Rain at noon', source: 'Weather report' },
});
const rule = (target: string, verdict: string) => ({
  type: 'rule',
  target,
  verdict,
});
const covered: [string, unknown] = [
  'bia',
  { type: 'attack', target: 's3', claim: { text: 'The ground was covered' } },
];

/** What the claim s1 is, and who still has to prove what. */
const after = (...moves: Moves) => {
  const { discussion, evaluation } = run([wet, ...moves]);
  return {
    s1: evaluation.statements['s1'],
    owed: unproven({ graph: discussion.graph, evaluation }).map(
      (item) => `${item.statement}:${item.owed_by.join()}`
    ),
  };
};

describe('the burden of proof', () => {
  test('what nobody contests needs no evidence', () => {
    expect(after()).toEqual({ s1: 'supported', owed: [] });
  });

  test('a contested premise falls until its author proves it', () => {
    expect(after(['bia', contest('s2', 's3')])).toEqual({
      s1: 'unsupported',
      owed: ['s2:ana', 's3:ana'],
    });
    expect(
      after(['bia', contest('s2', 's3')], ['ana', prove('s2', 's3')])
    ).toEqual({ s1: 'supported', owed: [] });
  });

  test('a bare objection falls once it is contested', () => {
    expect(after(covered).s1).toBe('unsupported');
    expect(after(covered, ['ana', contest('s4')])).toEqual({
      s1: 'supported',
      owed: ['s4:bia'],
    });
    expect(
      after(covered, ['ana', contest('s4')], ['bia', prove('s4')])
    ).toEqual({ s1: 'unsupported', owed: [] });
  });

  test('on the opponent, denying is not enough', () => {
    const shifted: Moves = [
      ['judge', { type: 'assign_burden', target: 's3', burden: 'opponent' }],
      ['bia', contest('s3')],
    ];
    expect(after(...shifted)).toEqual({ s1: 'supported', owed: ['s3:bia'] });
    expect(after(...shifted, covered).owed).toEqual(['s3:bia']);
    expect(after(...shifted, covered, ['bia', prove('s4')])).toEqual({
      s1: 'unsupported',
      owed: [],
    });
  });

  test('a ruling settles a contested premise', () => {
    expect(
      after(['bia', contest('s2')], ['judge', rule('s2', 'accepted')])
    ).toEqual({ s1: 'supported', owed: [] });
  });

  test('rewording drops the denial with the old words', () => {
    expect(
      after(
        ['bia', contest('s2')],
        [
          'ana',
          {
            type: 'reformulate',
            target: 's2',
            statement: { text: 'It rained at noon', formula: 'rain' },
          },
        ]
      )
    ).toEqual({ s1: 'supported', owed: [] });
  });
});

describe('evidence', () => {
  const proved: Moves = [
    ['bia', contest('s2')],
    ['ana', prove('s2')],
  ];

  test.each<[string, Moves]>([
    [
      'attacked',
      [['bia', { type: 'attack', target: 'e1', claim: { text: 'Forged' } }]],
    ],
    ['ruled rejected', [['judge', rule('e1', 'rejected')]]],
    ['retracted', [['ana', { type: 'retract', target: 'e1' }]]],
  ])('%s proves nothing', (_, moves) => {
    expect(after(...proved, ...moves)).toEqual({
      s1: 'unsupported',
      owed: ['s2:ana'],
    });
  });

  test('ruled accepted, it is closed and holds over an attack', () => {
    const attack = { type: 'attack', target: 'e1', claim: { text: 'Forged' } };
    expect(
      after(...proved, ['bia', attack], ['judge', rule('e1', 'accepted')]).s1
    ).toBe('supported');
    const { discussion: from } = run([
      wet,
      ...proved,
      ['judge', rule('e1', 'accepted')],
    ]);
    expect(refusal('bia', attack, { from })).toBe('STATEMENT_RULED');
  });

  test('one that stands is enough', () => {
    expect(
      after(...proved, ['ana', prove('s2')], ['judge', rule('e1', 'rejected')])
        .s1
    ).toBe('supported');
  });

  test('already given can be used for another statement', () => {
    const { discussion, event } = run([
      wet,
      ...proved,
      [
        'ana',
        { type: 'attach_evidence', targets: ['s3'], evidence: { ref: 'e1' } },
      ],
    ]);
    expect(event.created).toEqual([]);
    expect(discussion.graph.evidence).toMatchObject([
      { id: 'e1', author: 'ana', supports: ['s2', 's3'] },
    ]);
  });

  test('is a pivot when the claim depends on it', () => {
    const { graph } = run([wet, ...proved]).discussion;
    expect(
      pivots({ evaluator: truthTable, graph, statement: 's1' }).map(
        (item) => item.node
      )
    ).toEqual(['s2', 's3', 'l1', 'e1']);
  });
});

test.each([
  ['STATEMENT_ARGUED', 'bia', contest('s1')],
  ['STATEMENT_ARGUED', 'ana', prove('s1')],
  ['NODE_KIND_WRONG', 'bia', contest('d1')],
  ['NODE_KIND_WRONG', 'bia', contest('a1')],
  ['NOTHING_TO_DO', 'ana', contest('s4')],
  ['NOTHING_TO_DO', 'bia', contest('s3')],
  ['STATEMENT_RULED', 'bia', contest('s2')],
  ['NODE_NOT_FOUND', 'bia', contest('s4', 's9')],
  [
    'NODE_NOT_FOUND',
    'ana',
    { type: 'attach_evidence', targets: ['s3'], evidence: { ref: 'e9' } },
  ],
])('%s: %s plays %j', (code, participant, move) => {
  const { discussion: from } = run([
    wet,
    [
      'ana',
      {
        type: 'assert',
        claim: { text: 'Aside' },
        define: [{ name: 'x', meaning: 'X' }],
      },
    ],
    ['bia', contest('s3')],
    ['judge', rule('s2', 'accepted')],
  ]);
  const before = JSON.stringify(from);
  expect(refusal(participant, move, { from })).toBe(code);
  expect(JSON.stringify(from)).toBe(before);
});
