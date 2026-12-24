import { describe, expect, test } from 'vitest';

import { MAX_ATOMS, pivots, truthTable } from '../src/index.js';
import { open, refusal, run, wet } from './helpers.js';

const argue = (claim: string, ...premises: string[]): [string, unknown] => [
  'ana',
  {
    type: 'assert',
    claim: { text: claim, formula: claim },
    premises: premises.map((formula) => ({
      text: formula,
      formula,
      ...(formula.includes('->') ? { law: 'Assumed' } : {}),
    })),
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
      status: 'supported',
    });
    expect(evaluation.statements).toEqual({
      s1: 'supported',
      s2: 'supported',
      s3: 'supported',
      l1: 'supported',
    });
  });

  test('affirming the consequent is invalid, with the row that shows it', () => {
    const { evaluation } = run([argue('rain', 'rain -> wet', 'wet')]);
    expect(evaluation.arguments['a1']).toMatchObject({
      validity: 'invalid',
      counterexample: { rain: false, wet: true },
      status: 'unsupported',
    });
    expect(evaluation.statements['s1']).toBe('unsupported');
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
    expect(run([claim]).evaluation.statements['s1']).toBe('supported');
    expect(run([claim, ['bia', attack('s1')]]).evaluation.statements).toEqual({
      s1: 'unsupported',
      s2: 'supported',
    });
  });

  test('an attack on a premise brings the conclusion down', () => {
    const { evaluation } = run([wet, ['bia', attack('s2')]]);
    expect(evaluation.statements).toMatchObject({
      s2: 'unsupported',
      s1: 'unsupported',
    });
    expect(evaluation.arguments['a1']).toMatchObject({
      validity: 'valid',
      status: 'unsupported',
    });
  });

  test('an attack on the argument leaves its premises standing', () => {
    const { evaluation } = run([wet, ['bia', attack('a1')]]);
    expect(evaluation.statements).toMatchObject({
      s1: 'unsupported',
      s2: 'supported',
      s3: 'supported',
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
    expect(evaluation.attacks['k1']).toBe('unsupported');
    expect(evaluation.statements['s1']).toBe('supported');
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
    expect(evaluation.attacks['k1']).toBe('unsupported');
    expect(evaluation.statements['s1']).toBe('supported');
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
    expect(evaluation.statements['s1']).toBe('supported');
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
    expect(evaluation.statements['s1']).toBe('supported');
  });

  test('retracting a defeated argument does not bring its conclusion back', () => {
    const { evaluation } = run([
      wet,
      ['bia', attack('a1')],
      ['ana', { type: 'retract', target: 'a1' }],
    ]);
    expect(evaluation.statements['s1']).toBe('unsupported');
  });

  test('retracting the claim of an attack undoes it', () => {
    const { evaluation } = run([
      wet,
      ['bia', attack('s2')],
      ['bia', { type: 'retract', target: 's4' }],
    ]);
    expect(evaluation.statements['s1']).toBe('supported');
  });

  test('a ruling settles a premise over the attacks on it', () => {
    const attacked = run([wet, ['bia', attack('s2')]]);
    const ruled = run(
      [['judge', { type: 'rule', target: 's2', verdict: 'accepted' }]],
      {
        from: attacked.discussion,
      }
    );
    expect(ruled.evaluation.statements['s1']).toBe('supported');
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
    expect(discussion.graph.arguments[0]?.premises).toEqual(['s5', 's3', 'l1']);
    expect(discussion.graph.statements.at(-1)?.reformulates).toBe('s2');
    expect(evaluation.statements).toMatchObject({
      s2: 'unsupported',
      s5: 'supported',
      s1: 'supported',
    });
  });
});

describe('pivots', () => {
  const of = (moves: [string, unknown][], statement = 's1') =>
    pivots({
      evaluator: truthTable,
      graph: run(moves).discussion.graph,
      statement,
    }).map((node) => node.node);

  test('are the premises whose ruling changes the statement', () => {
    expect(of([wet])).toEqual(['s2', 's3', 'l1']);
    expect(
      of([wet, ['ana', { type: 'assert', claim: { text: 'Aside' } }]])
    ).toEqual(['s2', 's3', 'l1']);
  });

  test('leave out conclusions, and premises already ruled or taken back', () => {
    expect(
      of([
        wet,
        ['bia', attack('s2')],
        ['judge', { type: 'rule', target: 's2', verdict: 'accepted' }],
      ])
    ).toEqual(['s3', 'l1']);
    expect(of([wet, ['ana', { type: 'retract', target: 's2' }]])).toEqual([]);
  });

  test('refuse a statement that does not exist', () => {
    expect(() => of([wet], 's9')).toThrow('s9');
  });
});

describe('definitions', () => {
  const ban: [string, unknown] = [
    'ana',
    {
      type: 'assert',
      claim: { text: 'Ban phones', formula: 'ban' },
      premises: [
        { text: 'They distract', formula: 'distract' },
        {
          text: 'So ban them',
          formula: 'distract -> ban',
          law: 'School policy',
        },
      ],
      define: [
        { name: 'ban', meaning: 'No phone in class' },
        { name: 'distract', meaning: 'Phones distract' },
      ],
    },
  ];
  const strict = { domain: { ...open, require_definitions: true } };
  const reword = (statement: object) => ({
    type: 'reformulate',
    target: 'd1',
    statement,
  });

  test('are statements with ids of their own', () => {
    const { discussion, event, evaluation } = run([ban], strict);
    expect(event.created).toEqual(['d1', 'd2', 's1', 's2', 'l1', 'a1']);
    expect(discussion.graph.statements[0]).toMatchObject({
      id: 'd1',
      defines: 'ban',
      text: 'No phone in class',
      formula: null,
    });
    expect(evaluation.statements['s1']).toBe('supported');
  });

  test('take down what uses the name, and a ruling brings it back', () => {
    const attacked = run([ban, ['bia', attack('d1')]], strict);
    expect(attacked.evaluation.statements).toMatchObject({
      d1: 'unsupported',
      s1: 'unsupported',
      s2: 'supported',
      l1: 'unsupported',
    });
    const { graph } = attacked.discussion;
    expect(
      pivots({ evaluator: truthTable, graph, statement: 's1' })
    ).toContainEqual({
      node: 'd1',
      accepted: 'supported',
      rejected: 'unsupported',
    });
    const ruled = run(
      [['judge', { type: 'rule', target: 'd1', verdict: 'accepted' }]],
      { ...strict, from: attacked.discussion }
    );
    expect(ruled.evaluation.statements['s1']).toBe('supported');
  });

  test('reworded by their author, leave the attack behind and keep the name', () => {
    const { discussion, evaluation } = run(
      [
        ban,
        ['bia', attack('d1')],
        ['ana', reword({ text: 'No phone, save for access' })],
      ],
      strict
    );
    expect(discussion.graph.statements.at(-1)).toMatchObject({
      id: 'd3',
      defines: 'ban',
      reformulates: 'd1',
    });
    expect(evaluation.statements['s1']).toBe('supported');
  });

  test('cannot change under what someone else said with them', () => {
    const { discussion: from } = run(
      [
        ban,
        ['bia', { type: 'assert', claim: { text: 'No', formula: '!ban' } }],
      ],
      strict
    );
    const at = { ...strict, from };
    expect(refusal('ana', reword({ text: 'Other' }), at)).toBe(
      'DEFINITION_IN_USE'
    );
    expect(refusal('ana', { type: 'retract', target: 'd2' }, at)).toBe(
      'DEFINITION_IN_USE'
    );
  });

  test('free the name once retracted with nothing using it', () => {
    const define = [{ name: 'p', meaning: 'P' }];
    const { discussion } = run(
      [
        ['ana', { type: 'assert', claim: { text: 'A' }, define }],
        ['ana', { type: 'retract', target: 'd1' }],
        ['bia', { type: 'assert', claim: { text: 'B', formula: 'p' }, define }],
      ],
      strict
    );
    expect(discussion.graph.statements.map((node) => node.id)).toEqual([
      'd1',
      's1',
      'd2',
      's2',
    ]);
  });

  test.each([
    ['NAME_UNDEFINED', { type: 'assert', claim: { text: 'A', formula: 'x' } }],
    ['NAME_UNDEFINED', { type: 'formalize', target: 's1', formula: 'ban & x' }],
    [
      'NAME_DEFINED',
      {
        type: 'assert',
        claim: { text: 'A' },
        define: [{ name: 'ban', meaning: 'Other' }],
      },
    ],
    [
      'FORMULA_INVALID',
      {
        type: 'assert',
        claim: { text: 'A' },
        define: [{ name: 'a & b', meaning: 'Two' }],
      },
    ],
    ['NODE_KIND_WRONG', { type: 'formalize', target: 'd1', formula: 'ban' }],
    ['NODE_KIND_WRONG', reword({ text: 'A', formula: 'ban' })],
  ])('%s: %j', (code, move) => {
    const { discussion: from } = run([ban], strict);
    expect(refusal('ana', move, { ...strict, from })).toBe(code);
  });

  test('are optional unless the domain requires them', () => {
    expect(run([wet]).evaluation.statements['s1']).toBe('supported');
  });
});
