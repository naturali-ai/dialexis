import { describe, expect, test } from 'vitest';

import {
  allowedMoves,
  type Domain,
  evaluate,
  play,
  replay,
  start,
  truthTable,
  turns,
} from '../src/index.js';
import { open, people, refusal, run, wet } from './helpers.js';

const claim = { type: 'assert', claim: { text: 'A' } };
const pass = { type: 'pass' };

describe('a refused move', () => {
  const { discussion: from } = run([
    wet,
    ['bia', { type: 'attack', target: 's2', claim: { text: 'No' } }],
  ]);

  test.each([
    ['MOVE_INVALID', 'ana', 'assert'],
    ['MOVE_INVALID', 'ana', { type: 'win' }],
    ['MOVE_INVALID', 'ana', { ...claim, role: 'judge' }],
    ['MOVE_INVALID', 'ana', { type: 'attack', claim: { text: 'No target' } }],
    [
      'MOVE_INVALID',
      'ana',
      { type: 'attach_evidence', targets: ['s1'], evidence: { text: 'x' } },
    ],
    [
      'FORMULA_INVALID',
      'ana',
      { type: 'assert', claim: { text: 'A', formula: 'p &' } },
    ],
    [
      'FORMULA_INVALID',
      'ana',
      { ...claim, premises: [{ text: 'B', formula: ')' }] },
    ],
    [
      'FORMULA_INVALID',
      'ana',
      { type: 'formalize', target: 's1', formula: '?' },
    ],
    [
      'FORMULA_INVALID',
      'ana',
      { type: 'assert', claim: { text: 'A', formula: '!(p -> q)' } },
    ],
    [
      'FORMULA_INVALID',
      'ana',
      { type: 'assert', claim: { text: 'A', formula: 'r -> !(p -> q) | s' } },
    ],
    ['PARTICIPANT_UNKNOWN', 'eve', claim],
    [
      'MOVE_NOT_ALLOWED',
      'ana',
      { type: 'rule', target: 's2', verdict: 'accepted' },
    ],
    ['NODE_NOT_FOUND', 'ana', { type: 'ask', target: 's9', text: 'Why?' }],
    ['NODE_NOT_FOUND', 'ana', { ...claim, premises: [{ ref: 's9' }] }],
    [
      'NODE_KIND_WRONG',
      'ana',
      { type: 'attack', target: 'k1', claim: { text: 'B' } },
    ],
    [
      'NODE_KIND_WRONG',
      'ana',
      { type: 'defend', target: 's1', claim: { text: 'B' } },
    ],
    ['NOT_THE_AUTHOR', 'bia', { type: 'retract', target: 's1' }],
    ['NOT_THE_AUTHOR', 'bia', { type: 'confirm', target: 's1' }],
    [
      'NOT_THE_AUTHOR',
      'bia',
      { type: 'reformulate', target: 's1', statement: { text: 'B' } },
    ],
    ['NOTHING_TO_DO', 'ana', { type: 'assert', claim: { ref: 's1' } }],
    ['NOTHING_TO_DO', 'ana', { type: 'confirm', target: 's1' }],
    ['NOTHING_TO_DO', 'bia', { type: 'formalize', target: 's1', formula: 'q' }],
    [
      'CIRCULAR',
      'ana',
      { type: 'assert', claim: { ref: 's1' }, premises: [{ ref: 's1' }] },
    ],
    ['CIRCULAR', 'ana', { type: 'attack', target: 's1', claim: { ref: 's1' } }],
    [
      'STATEMENT_ARGUED',
      'judge',
      { type: 'rule', target: 's1', verdict: 'accepted' },
    ],
  ])('%s: %s plays %j', (code, participant, move) => {
    const before = JSON.stringify(from);
    expect(refusal(participant, move, { from })).toBe(code);
    expect(JSON.stringify(from)).toBe(before);
  });

  test('a ruled premise is closed until it is ruled open', () => {
    const { discussion } = run(
      [['judge', { type: 'rule', target: 's3', verdict: 'accepted' }]],
      { from }
    );
    for (const [participant, move] of [
      ['bia', { type: 'attack', target: 's3', claim: { text: 'No' } }],
      [
        'ana',
        { type: 'assert', claim: { ref: 's3' }, premises: [{ text: 'B' }] },
      ],
      ['ana', { type: 'reformulate', target: 's3', statement: { text: 'B' } }],
      ['ana', { type: 'formalize', target: 's3', formula: 'wet' }],
    ] as const) {
      expect(refusal(participant, move, { from: discussion })).toBe(
        'STATEMENT_RULED'
      );
    }
  });

  test('a retracted or reworded node is out of reach', () => {
    const { discussion } = run(
      [
        ['ana', { type: 'retract', target: 's2' }],
        [
          'ana',
          { type: 'reformulate', target: 's3', statement: { text: 'B' } },
        ],
      ],
      { from }
    );
    expect(
      refusal(
        'bia',
        { type: 'ask', target: 's2', text: '?' },
        { from: discussion }
      )
    ).toBe('NODE_RETIRED');
    expect(
      refusal(
        'bia',
        { type: 'ask', target: 's3', text: '?' },
        { from: discussion }
      )
    ).toBe('NODE_RETIRED');
  });
});

describe('turns', () => {
  const domain: Domain = {
    roles: {
      pro: {
        moves: ['assert', 'defend'],
        phases: { closing: ['ask'] },
        anytime: ['confirm'],
        max_moves: 2,
      },
      con: { moves: ['assert', 'attack'] },
      teacher: { moves: ['ask'], anytime: ['rule'] },
    },
    protocol: turns({
      phases: [
        { name: 'debate', order: ['pro', 'con'], rounds: 3 },
        { name: 'closing', order: ['pro', 'teacher'], rounds: 1 },
      ],
    }),
    evaluator: truthTable,
  };
  const participants = [
    { id: 'p1', role: 'pro' },
    { id: 'p2', role: 'pro' },
    { id: 'c1', role: 'con' },
    { id: 't1', role: 'teacher' },
  ];
  const begin = () => start({ domain, participants });

  test('anyone of the role takes its turn, and the phases follow', () => {
    let discussion = begin();
    const seen = [];
    for (const participant of [
      'p2',
      'c1',
      'p1',
      'c1',
      'p2',
      'c1',
      'p1',
      't1',
    ]) {
      seen.push([discussion.turn.phase, discussion.turn.next.join()]);
      const type =
        discussion.turn.phase === 'closing'
          ? { type: 'ask', target: 's1', text: '?' }
          : claim;
      discussion = run([[participant, type]], {
        domain,
        from: discussion,
      }).discussion;
    }
    expect(seen).toEqual([
      ['debate', 'p1,p2'],
      ['debate', 'c1'],
      ['debate', 'p1,p2'],
      ['debate', 'c1'],
      ['debate', 'p1,p2'],
      ['debate', 'c1'],
      ['closing', 'p1,p2'],
      ['closing', 't1'],
    ]);
    expect(discussion.turn).toMatchObject({
      phase: null,
      next: [],
      finished: true,
    });
    expect(
      refusal(
        't1',
        { type: 'rule', target: 's1', verdict: 'accepted' },
        { domain, from: discussion }
      )
    ).toBe('DISCUSSION_FINISHED');
    expect(allowedMoves({ domain, discussion, participant: 't1' })).toEqual([]);
  });

  test('a round of passes ends the phase, and one move keeps it', () => {
    const kept = run(
      [
        ['p1', pass],
        ['c1', claim],
      ],
      { domain, from: begin() }
    );
    expect(kept.discussion.turn.phase).toBe('debate');
    const ended = run(
      [
        ['p1', pass],
        ['c1', pass],
      ],
      { domain, from: kept.discussion }
    );
    expect(ended.discussion.turn.phase).toBe('closing');
  });

  test('a move out of turn is refused, unless the role may make it anytime', () => {
    const { discussion } = run([['p1', claim]], { domain, from: begin() });
    expect(refusal('p1', claim, { domain, from: discussion })).toBe(
      'NOT_YOUR_TURN'
    );
    expect(refusal('t1', pass, { domain, from: discussion })).toBe(
      'NOT_YOUR_TURN'
    );
    const ruled = run(
      [['t1', { type: 'rule', target: 's1', verdict: 'rejected' }]],
      { domain, from: discussion }
    );
    expect(ruled.discussion.turn).toEqual(discussion.turn);
  });

  test('a phase can replace the moves of a role', () => {
    const { discussion } = run(
      [
        ['p1', pass],
        ['c1', pass],
      ],
      { domain, from: begin() }
    );
    expect(allowedMoves({ domain, discussion, participant: 'p1' })).toEqual([
      'ask',
      'pass',
      'confirm',
    ]);
    expect(refusal('p1', claim, { domain, from: discussion })).toBe(
      'MOVE_NOT_ALLOWED'
    );
  });

  test('past its limit a participant can only pass', () => {
    const { discussion } = run(
      [
        ['p1', claim],
        ['c1', claim],
        ['p1', claim],
        ['c1', claim],
      ],
      { domain, from: begin() }
    );
    expect(refusal('p1', claim, { domain, from: discussion })).toBe(
      'MOVE_LIMIT_REACHED'
    );
    expect(allowedMoves({ domain, discussion, participant: 'p1' })).toEqual([
      'pass',
    ]);
    expect(allowedMoves({ domain, discussion, participant: 'p2' })).toContain(
      'assert'
    );
  });

  test('a setup that cannot run is refused at the start', () => {
    expect(() =>
      start({ domain, participants: participants.slice(0, 3) })
    ).toThrow('"teacher"');
    expect(() =>
      start({
        domain,
        participants: [...participants, { id: 'x', role: 'toString' }],
      })
    ).toThrow('toString');
    expect(() =>
      start({ domain, participants: [...participants, participants[0]!] })
    ).toThrow('repeated');
    expect(() => turns({ phases: [] })).toThrow();
    expect(() =>
      turns({ phases: [{ name: 'x', order: ['pro'], rounds: 0 }] })
    ).toThrow('"x"');
  });
});

describe('the event log', () => {
  const moves: [string, unknown][] = [
    wet,
    ['bia', { type: 'attack', target: 's2', claim: { text: 'No' } }],
    ['judge', { type: 'rule', target: 's2', verdict: 'accepted' }],
    [
      'ana',
      {
        type: 'attach_evidence',
        targets: ['s3'],
        evidence: { text: 'Photo', source: 'https://example.com' },
      },
    ],
  ];
  const { discussion } = run(moves);
  const stored = JSON.parse(JSON.stringify(discussion));

  test('rebuilds the discussion after a round trip through JSON', () => {
    expect(stored).toEqual(discussion);
    expect(
      replay({ domain: open, participants: people, events: stored.events })
    ).toEqual(discussion);
  });

  test('goes back to a point, from which another path can be played', () => {
    const back = replay({
      domain: open,
      participants: people,
      events: stored.events.slice(0, 2),
    });
    expect(evaluate({ domain: open, discussion: back }).statements['s1']).toBe(
      'unsupported'
    );
    const { evaluation } = run([['bia', { type: 'retract', target: 'k1' }]], {
      from: back,
    });
    expect(evaluation.statements['s1']).toBe('supported');
  });

  test('says who did what, and keeps the time the caller gives', () => {
    const result = play({
      domain: open,
      discussion,
      participant: 'bia',
      move: claim,
      at: '2030-01-01T00:00:00Z',
    });
    expect(result).toMatchObject({
      ok: true,
      event: {
        seq: 5,
        participant: 'bia',
        role: 'debater',
        phase: 'debate',
        created: ['s5'],
        at: '2030-01-01T00:00:00Z',
      },
    });
  });

  test.each([
    ['reordered', [stored.events[1], stored.events[0]]],
    ['cut', stored.events.slice(1, 3)],
    ['altered', [{ ...stored.events[0], created: ['s1'] }]],
  ])('%s, it is refused', (_, events) => {
    expect(() =>
      replay({ domain: open, participants: people, events })
    ).toThrow();
  });
});
