import { describe, expect, test } from 'vitest';

import { truthTable } from '../src/index.js';
import { refusal, run } from './helpers.js';

const gravity = {
  text: 'What has no support falls',
  formula: 'no_support -> falls',
  law: 'Law of gravity',
};
const fell: [string, unknown] = [
  'ana',
  {
    type: 'assert',
    claim: { text: 'He fell', formula: 'falls' },
    premises: [{ text: 'He had no support', formula: 'no_support' }, gravity],
  },
];
const state = (claim: object) => ({ type: 'assert', claim });
const reword = (target: string, statement: object) => ({
  type: 'reformulate',
  target,
  statement,
});

test('a law and a fact have ids of their own', () => {
  const { event, discussion } = run([fell]);
  expect(event.created).toEqual(['s1', 's2', 'l1', 'a1']);
  expect(discussion.graph.statements.map((node) => node.law)).toEqual([
    null,
    null,
    'Law of gravity',
  ]);
});

test.each([
  ['falls', 'fact'],
  ['p & !q', 'fact'],
  ['p & q -> r', 'law'],
  ['p -> (q -> r)', 'law'],
  ['p & (p -> q)', 'mixed'],
  ['(p -> q) & (q -> r)', 'mixed'],
])('%s is the formula of: %s', (formula, form) => {
  expect(truthTable.formOf(formula)).toBe(form);
});

describe('neither passes for the other', () => {
  const { discussion: from } = run([
    fell,
    ['ana', state({ text: 'He slipped' })],
  ]);

  test.each<[string, unknown]>([
    ['LAW_UNMARKED', state({ text: 'A', formula: 'p -> q' })],
    ['LAW_UNMARKED', state({ text: 'A', formula: 'p & (p -> q)' })],
    [
      'LAW_UNMARKED',
      state({ text: 'A', formula: '(p -> q) & (q -> r)', law: 'X' }),
    ],
    ['LAW_UNMARKED', { type: 'formalize', target: 's3', formula: 'p -> q' }],
    ['LAW_UNMARKED', reword('s2', { text: 'A', formula: 'p -> q' })],
    ['LAW_NOT_CONDITIONAL', state({ text: 'He fell', law: 'X' })],
    [
      'LAW_NOT_CONDITIONAL',
      state({ text: 'He fell', formula: 'falls', law: 'X' }),
    ],
    ['LAW_NOT_CONDITIONAL', { type: 'formalize', target: 'l1', formula: 'p' }],
    ['LAW_NOT_CONDITIONAL', reword('l1', { text: 'A', formula: 'p' })],
    ['NODE_KIND_WRONG', reword('s2', gravity)],
  ])('%s: %j', (code, move) => {
    expect(refusal('ana', move, { from })).toBe(code);
  });
});

test.each([
  { type: 'contest', targets: ['l1'] },
  {
    type: 'attach_evidence',
    targets: ['l1'],
    evidence: { text: 'An apple', source: 'A garden' },
  },
])('nobody has to prove a law: %j', (move) => {
  const { discussion: from } = run([fell]);
  expect(refusal('bia', move, { from })).toBe('NODE_KIND_WRONG');
});

test('a law that does not hold falls everywhere; one that does not apply, there', () => {
  const again: [string, unknown] = [
    'ana',
    {
      type: 'assert',
      claim: { text: 'It fell', formula: 'falls' },
      premises: [
        { text: 'It had no support', formula: 'no_support' },
        { ref: 'l1' },
      ],
    },
  ];
  const attack = (target: string): [string, unknown] => [
    'bia',
    { type: 'attack', target, claim: { text: 'In orbit' } },
  ];
  expect(run([fell, again, attack('l1')]).evaluation.statements).toMatchObject({
    s1: 'unsupported',
    s3: 'unsupported',
  });
  expect(run([fell, again, attack('a1')]).evaluation.statements).toMatchObject({
    s1: 'unsupported',
    s3: 'supported',
    l1: 'supported',
  });
});

test('a reworded law keeps its source, unless it gets another', () => {
  const law = (statement: object) =>
    run([
      fell,
      ['ana', reword('l1', statement)],
    ]).discussion.graph.statements.at(-1);
  const { text, formula } = gravity;
  expect(law({ text, formula })).toMatchObject({
    id: 'l2',
    law: 'Law of gravity',
  });
  expect(law({ text, formula, law: 'Newton' })?.law).toBe('Newton');
});
