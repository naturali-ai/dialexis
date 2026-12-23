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

test('a debate where nobody plays ends', async () => {
  const { store } = memory();
  let state = await next(store);
  while ('finished' in state && !state.finished) {
    state = await next(store, state.moves);
  }
  expect(state).toMatchObject({ next: null, moves: 2 });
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

describe('the view', () => {
  test('shows ids, statuses, formulas and what is wrong with an argument', async () => {
    const { store } = memory();
    await next(store);
    await play(store, 'pro', {
      type: 'assert',
      claim: { text: 'It rained', formula: 'rain' },
      premises: [
        { text: 'Rain wets', formula: 'rain -> wet' },
        { text: 'It is wet', formula: 'wet' },
      ],
    });
    const state = await run({ store, input: { action: 'read', debate: 'd' } });
    expect('view' in state && state.view).toBe(
      [
        'Topic: Tea',
        '',
        'Statements:',
        's1 [rejected] (pro) It rained {rain}',
        's2 [accepted] (pro) Rain wets {rain -> wet}',
        's3 [accepted] (pro) It is wet {wet}',
        '',
        'Arguments:',
        'a1 [rejected, invalid: The premises can be true while the conclusion is false.] (pro) s2 + s3 => s1',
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
