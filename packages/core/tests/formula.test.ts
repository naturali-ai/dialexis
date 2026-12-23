import { describe, expect, test } from 'vitest';

import { atomsOf, isTrue, parseFormula } from '../src/index.js';

const parse = (text: string) => {
  const result = parseFormula(text);
  if (!result.ok) throw new Error(result.message);
  return result.formula;
};

describe('parseFormula', () => {
  test.each([
    ['!p & q', '(!p) & q'],
    ['p & q | r', '(p & q) | r'],
    ['p | q -> r', '(p | q) -> r'],
    ['p -> q -> r', 'p -> (q -> r)'],
    ['¬p ∧ q ∨ r → s', '!p & q | r -> s'],
  ])('%s reads as %s', (text, same) => {
    expect(parse(text)).toEqual(parse(same));
  });

  test('names may have accents, digits and underscores', () => {
    expect([...atomsOf(parse('ação_1 -> não_pagou'))]).toEqual([
      'ação_1',
      'não_pagou',
    ]);
  });

  test.each(['', '   ', 'p q', 'p &', '(p', 'p)', '-> p', 'p + q', '1p', '()'])(
    '"%s" is refused with a message',
    (text) => {
      const result = parseFormula(text);
      expect(result.ok).toBe(false);
      expect(result).toHaveProperty('message', expect.stringMatching(/\.$/));
    }
  );

  test('the longest formula a move takes does not overflow the stack', () => {
    expect(parseFormula(`${'!'.repeat(999)}p`).ok).toBe(true);
    expect(parseFormula('('.repeat(1000)).ok).toBe(false);
  });
});

test.each([
  ['p -> q', [true, false, true, true]],
  ['p & q', [true, false, false, false]],
  ['p | q', [true, true, true, false]],
  ['!p', [false, false, true, true]],
])('the truth table of %s', (text, expected) => {
  const rows = [
    { p: true, q: true },
    { p: true, q: false },
    { p: false, q: true },
    { p: false, q: false },
  ];
  expect(rows.map((row) => isTrue(parse(text), row))).toEqual(expected);
});
