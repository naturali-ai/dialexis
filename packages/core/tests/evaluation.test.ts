import { describe, expect, test } from 'vitest';

import { MAX_ATOMS, pivots, truthTable } from '../src/index.js';
import { run, wet } from './helpers.js';

const argue = (claim: string, ...premises: string[]): [string, unknown] => [
  'ana',
  {
    type: 'assert',
    claim: { text: claim, formula: claim },
    premises: premises.map((formula) => ({ text: formula, formula })),
  },
];
const attack = (target: string, claim: object = { text: 'No' }) => ({
  type: 'attack',
  target,
  claim,
});

describe('the truth table', () => {
  test('a valid argument carries its conclusion', () => {
    const { evaluation } = run([wet]);
    expect(evaluation.arguments['a1']).toEqual({
      validity: 'valid',
      reason: null,
      counterexample: null,
      status: 'accepted',
    });
    expect(evaluation.statements).toEqual({
      s1: 'accepted',
      s2: 'accepted',
      s3: 'accepted',
    });
  });

  test('affirming the consequent is invalid, with the row that shows it', () => {
    const { evaluation } = run([argue('rain', 'rain -> wet', 'wet')]);
    expect(evaluation.arguments['a1']).toMatchObject({
      validity: 'invalid',
      counterexample: { rain: false, wet: true },
      status: 'rejected',
    });
    expect(evaluation.statements['s1']).toBe('rejected');
  });

  test('contradictory premises prove nothing', () => {
    const { evaluation } = run([argue('q', 'p', '!p')]);
    expect(evaluation.arguments['a1']).toMatchObject({
      validity: 'invalid',
      counterexample: null,
    });
  });

  test('an argument with no formula, or too many names, is not decided', () => {
    const names = Array.from({ length: MAX_ATOMS + 1 }, (_, i) => `p${i}`);
    const { evaluation } = run([
      [
        'ana',
        { type: 'assert', claim: { text: 'A' }, premises: [{ text: 'B' }] },
      ],
      argue('p0', names.join(' & ')),
    ]);
    expect(evaluation.arguments['a1']).toMatchObject({ validity: 'unknown' });
    expect(evaluation.arguments['a2']).toMatchObject({ validity: 'unknown' });
    expect(evaluation.statements).toMatchObject({
      s1: 'undecided',
      s3: 'undecided',
    });
  });

  test("a formula counts only once the statement's author confirms it", () => {
    const { discussion, evaluation } = run([
      [
        'ana',
        {
          type: 'assert',
          claim: { text: 'A' },
          premises: [{ text: 'B', formula: 'p' }],
        },
      ],
      ['bia', { type: 'formalize', target: 's1', formula: 'p | q' }],
    ]);
    expect(evaluation.arguments['a1']?.validity).toBe('unknown');
    const after = run([['ana', { type: 'confirm', target: 's1' }]], {
      from: discussion,
    });
    expect(after.evaluation.arguments['a1']?.validity).toBe('valid');
  });
});

test.each(['p & !q', '!p -> q', '!(p & q)', 'p -> (q -> r)'])(
  '%s is a formula the truth table takes',
  (formula) => {
    expect(truthTable.checkFormula(formula)).toBeNull();
  }
);

describe('what stands', () => {
  test('a claim with no reasons stands until attacked', () => {
    const claim: [string, unknown] = [
      'ana',
      { type: 'assert', claim: { text: 'A' } },
    ];
    expect(run([claim]).evaluation.statements['s1']).toBe('accepted');
    expect(run([claim, ['bia', attack('s1')]]).evaluation.statements).toEqual({
      s1: 'rejected',
      s2: 'accepted',
    });
  });

  test('an attack on a premise brings the conclusion down', () => {
    const { evaluation } = run([wet, ['bia', attack('s2')]]);
    expect(evaluation.statements).toMatchObject({
      s2: 'rejected',
      s1: 'rejected',
    });
    expect(evaluation.arguments['a1']).toMatchObject({
      validity: 'valid',
      status: 'rejected',
    });
  });

  test('an attack on the argument leaves its premises standing', () => {
    const { evaluation } = run([wet, ['bia', attack('a1')]]);
    expect(evaluation.statements).toMatchObject({
      s1: 'rejected',
      s2: 'accepted',
      s3: 'accepted',
    });
  });

  test.each([
    [
      'answering the attack',
      { type: 'defend', target: 'k1', claim: { text: 'Off topic' } },
    ],
    ['attacking its claim', attack('s4')],
  ])('%s restores what it had defeated', (_, answer) => {
    const { evaluation } = run([wet, ['bia', attack('s2')], ['ana', answer]]);
    expect(evaluation.attacks['k1']).toBe('rejected');
    expect(evaluation.statements['s1']).toBe('accepted');
  });

  test('an attack whose own argument is invalid has no effect', () => {
    const { evaluation } = run([
      wet,
      [
        'bia',
        {
          ...attack('s2', { text: 'It did not rain', formula: '!rain' }),
          premises: [{ text: 'It was sunny', formula: 'sun' }],
        },
      ],
    ]);
    expect(evaluation.attacks['k1']).toBe('rejected');
    expect(evaluation.statements['s1']).toBe('accepted');
  });

  test('a mutual attack leaves both sides undecided', () => {
    const { evaluation } = run([
      ['ana', { type: 'assert', claim: { text: 'A' } }],
      ['bia', attack('s1')],
      ['ana', attack('s2', { ref: 's1' })],
    ]);
    expect(evaluation.statements).toEqual({ s1: 'undecided', s2: 'undecided' });
  });

  test("a bad argument from someone else does not sink a rival's claim", () => {
    const { evaluation } = run([
      ['ana', { type: 'assert', claim: { text: 'A', formula: 'p' } }],
      [
        'bia',
        {
          type: 'assert',
          claim: { ref: 's1' },
          premises: [{ text: 'B', formula: 'q' }],
        },
      ],
    ]);
    expect(evaluation.arguments['a1']?.validity).toBe('invalid');
    expect(evaluation.statements['s1']).toBe('accepted');
  });

  test('one argument that holds is enough', () => {
    const { evaluation } = run([
      wet,
      ['bia', attack('a1')],
      [
        'ana',
        {
          type: 'assert',
          claim: { ref: 's1' },
          premises: [{ text: 'I saw it', formula: 'wet & seen' }],
        },
      ],
    ]);
    expect(evaluation.statements['s1']).toBe('accepted');
  });

  test('retracting a defeated argument does not bring its conclusion back', () => {
    const { evaluation } = run([
      wet,
      ['bia', attack('a1')],
      ['ana', { type: 'retract', target: 'a1' }],
    ]);
    expect(evaluation.statements['s1']).toBe('rejected');
  });

  test('retracting the claim of an attack undoes it', () => {
    const { evaluation } = run([
      wet,
      ['bia', attack('s2')],
      ['bia', { type: 'retract', target: 's4' }],
    ]);
    expect(evaluation.statements['s1']).toBe('accepted');
  });

  test('a ruling settles a premise over the attacks on it', () => {
    const attacked = run([wet, ['bia', attack('s2')]]);
    const ruled = run(
      [['judge', { type: 'rule', target: 's2', verdict: 'accepted' }]],
      {
        from: attacked.discussion,
      }
    );
    expect(ruled.evaluation.statements['s1']).toBe('accepted');
    const reopened = run(
      [['judge', { type: 'rule', target: 's2', verdict: 'open' }]],
      {
        from: ruled.discussion,
      }
    );
    expect(reopened.evaluation).toEqual(attacked.evaluation);
  });

  test('a reworded premise takes the place of the old one, without its attacks', () => {
    const { discussion, evaluation } = run([
      wet,
      ['bia', attack('s2')],
      [
        'ana',
        {
          type: 'reformulate',
          target: 's2',
          statement: { text: 'It rained at night', formula: 'rain' },
        },
      ],
    ]);
    expect(discussion.graph.arguments[0]?.premises).toEqual(['s5', 's3']);
    expect(discussion.graph.statements[4]?.reformulates).toBe('s2');
    expect(evaluation.statements).toMatchObject({
      s2: 'rejected',
      s5: 'accepted',
      s1: 'accepted',
    });
  });
});

describe('pivots', () => {
  const of = (moves: [string, unknown][], statement = 's1') =>
    pivots({
      evaluator: truthTable,
      graph: run(moves).discussion.graph,
      statement,
    }).map((node) => node.premise);

  test('are the premises whose ruling changes the statement', () => {
    expect(of([wet])).toEqual(['s2', 's3']);
    expect(
      of([wet, ['ana', { type: 'assert', claim: { text: 'Aside' } }]])
    ).toEqual(['s2', 's3']);
  });

  test('leave out conclusions, and premises already ruled or taken back', () => {
    expect(
      of([
        wet,
        ['bia', attack('s2')],
        ['judge', { type: 'rule', target: 's2', verdict: 'accepted' }],
      ])
    ).toEqual(['s3']);
    expect(of([wet, ['ana', { type: 'retract', target: 's2' }]])).toEqual([]);
  });

  test('refuse a statement that does not exist', () => {
    expect(() => of([wet], 's9')).toThrow('s9');
  });
});
