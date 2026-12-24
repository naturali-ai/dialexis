import { describe, expect, test } from 'vitest';

import { run } from '../src/debate.js';
import type { Debate, Store } from '../src/store.js';

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** A store in memory that, like a collection, refuses a stale version. */
const memory = () => {
  const items = new Map<string, { debate: Debate; version: number }>();
  const store: Store = {
    read: async (id) => copy(items.get(id) ?? null),
    write: async ({ id, debate, version }) => {
      const current = items.get(id)?.version ?? 0;
      if (version !== null && version !== current) return false;
      items.set(id, { debate: copy(debate), version: current + 1 });
      return true;
    },
  };
  return { store, items };
};

const next = (store: Store, seen?: number) =>
  run({ store, input: { action: 'next', debate: 'd', topic: 'Tea', seen } });
const play = (store: Store, participant: string, move: unknown) =>
  run({ store, input: { action: 'play', debate: 'd', participant, move } });
const claim = (text: string) => ({ type: 'assert', claim: { text } });

test('opens a debate once and says who acts', async () => {
  const { store, items } = memory();
  expect(await next(store)).toMatchObject({
    next: 'pro',
    moves: 0,
    finished: false,
  });
  await play(store, 'pro', claim('A'));
  expect(await next(store, 0)).toMatchObject({ next: 'con', moves: 1 });
  expect(items.get('d')?.version).toBe(2);
});

test('someone who was called and did not play passes, only once', async () => {
  const { store } = memory();
  await next(store);
  expect(await next(store, 0)).toMatchObject({ next: 'con', moves: 1 });
  expect(await next(store, 0)).toMatchObject({ next: 'con', moves: 1 });
});

test('a debate where nobody plays waits for the moderator', async () => {
  const { store } = memory();
  let state = await next(store);
  for (let call = 0; call < 4; call += 1) {
    state = await next(store, 'moves' in state ? state.moves : undefined);
  }
  expect(state).toMatchObject({ next: 'moderator', moves: 2, claim: null });
  await play(store, 'moderator', { type: 'pass' });
  expect(await next(store, 2)).toMatchObject({ next: null, finished: true });
});

test('a refused move says why and what is allowed, and stores nothing', async () => {
  const { store, items } = memory();
  await next(store);
  expect(
    await play(store, 'pro', {
      type: 'rule',
      target: 's1',
      verdict: 'accepted',
    })
  ).toMatchObject({
    accepted: false,
    error: { code: 'MOVE_NOT_ALLOWED' },
    allowed_moves: expect.arrayContaining(['assert']),
  });
  expect(items.get('d')?.version).toBe(1);
});

test('of two moves at once for one turn, one is played', async () => {
  const { store, items } = memory();
  await next(store);
  const results = await Promise.all([
    play(store, 'pro', claim('A')),
    play(store, 'pro', claim('B')),
  ]);
  expect(
    results.map((item) => 'accepted' in item && item.accepted).sort()
  ).toEqual([false, true]);
  expect(items.get('d')?.debate.events).toHaveLength(1);
});

test('two moves at once that both fit are both kept', async () => {
  const { store, items } = memory();
  await next(store);
  await play(store, 'pro', claim('A'));
  await Promise.all([
    play(store, 'con', claim('B')),
    play(store, 'moderator', {
      type: 'rule',
      target: 's1',
      verdict: 'rejected',
    }),
  ]);
  expect(items.get('d')?.debate.events).toHaveLength(3);
});

test('the moderator settles the last attack, and the thesis is recomputed', async () => {
  const { store } = memory();
  await next(store);
  await play(store, 'pro', {
    type: 'assert',
    claim: { text: 'Ban', formula: 'ban' },
    premises: [
      { text: 'Harm', formula: 'harm' },
      { text: 'Rule', formula: 'harm -> ban', law: 'School policy' },
    ],
    define: [
      { name: 'ban', meaning: 'Phones are banned' },
      { name: 'harm', meaning: 'Phones do harm' },
    ],
  });
  await play(store, 'con', {
    type: 'attack',
    target: 's2',
    claim: { text: 'No harm', formula: '!harm' },
  });
  await play(store, 'pro', { type: 'pass' });
  const judging = await play(store, 'con', { type: 'pass' });
  expect(judging).toMatchObject({
    next: 'moderator',
    claim: { id: 's1', status: 'unsupported' },
    pivots: [
      { node: 's2', accepted: 'supported', rejected: 'unsupported' },
      { node: 's3', accepted: 'unsupported', rejected: 'supported' },
    ],
  });
  const ruled = await play(store, 'moderator', {
    type: 'rule',
    target: 's3',
    verdict: 'rejected',
  });
  expect(ruled).toMatchObject({
    next: 'moderator',
    claim: { status: 'supported' },
  });
});

test('a name nobody defined is refused', async () => {
  const { store } = memory();
  await next(store);
  expect(
    await play(store, 'pro', {
      type: 'assert',
      claim: { text: 'A', formula: 'a' },
    })
  ).toMatchObject({ accepted: false, error: { code: 'NAME_UNDEFINED' } });
});

test('the thesis follows its latest wording', async () => {
  const { store } = memory();
  await next(store);
  await play(store, 'pro', claim('A'));
  await play(store, 'con', claim('X'));
  const state = await play(store, 'pro', {
    type: 'reformulate',
    target: 's1',
    statement: { text: 'B' },
  });
  expect(state).toMatchObject({ claim: { id: 's3', text: 'B' } });
});

describe('the view', () => {
  test('shows ids, statuses, formulas and what is wrong with an argument', async () => {
    const { store } = memory();
    await next(store);
    await play(store, 'pro', {
      type: 'assert',
      claim: { text: 'It rained', formula: 'rain' },
      premises: [
        { text: 'Rain wets', formula: 'rain -> wet', law: 'Experience' },
        { text: 'It is wet', formula: 'wet' },
      ],
      define: [
        { name: 'rain', meaning: 'It rained today' },
        { name: 'wet', meaning: 'The ground is wet' },
      ],
    });
    const state = await run({ store, input: { action: 'read', debate: 'd' } });
    expect('view' in state && state.view).toBe(
      [
        'Topic: Tea',
        'Thesis, not supported by these arguments: s1 It rained',
        '',
        'Facts:',
        's1 [unsupported] (pro) It rained {rain}',
        's2 [supported] (pro) It is wet {wet}',
        '',
        'Laws:',
        'l1 [supported] (pro) Rain wets {rain -> wet}, from: Experience',
        '',
        'Definitions:',
        'd1 [supported] (pro) rain: It rained today',
        'd2 [supported] (pro) wet: The ground is wet',
        '',
        'Arguments:',
        'a1 [unsupported, invalid: The premises can be true while the conclusion is false.] (pro) l1 + s2 => s1',
        '',
        'Moves so far: 1. To act: con.',
      ].join('\n')
    );
  });
});

test('a debate that does not exist is not read', async () => {
  await expect(
    run({ store: memory().store, input: { action: 'read', debate: 'x' } })
  ).rejects.toThrow('no debate');
});
