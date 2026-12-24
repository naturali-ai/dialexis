import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { nextVersion } from './nextVersion.mjs';

const next = (version, ...messages) => nextVersion({ version, messages });

test('a fix, perf, refactor or revert is a patch', () => {
  for (const type of ['fix', 'perf', 'refactor', 'revert']) {
    assert.equal(next('0.2.0', `${type}(core): something`), '0.2.1');
  }
});

test('a feat is a minor', () => {
  assert.equal(next('0.2.3', 'feat(core): something'), '0.3.0');
});

test('a breaking change is a major from 1.0.0, a minor before', () => {
  assert.equal(next('1.4.2', 'fix(core)!: something'), '2.0.0');
  assert.equal(next('0.4.2', 'fix!: something'), '0.5.0');
  assert.equal(
    next('1.0.0', 'fix: something\n\nBREAKING CHANGE: it moved'),
    '2.0.0'
  );
});

test('the largest bump wins', () => {
  assert.equal(
    next('0.2.0', 'fix: a', 'feat: b', 'docs: c'),
    '0.3.0'
  );
});

test('docs, ci, chore, test, build and other messages release nothing', () => {
  assert.equal(
    next('0.2.0', 'docs: a', 'ci: b', 'chore: c', 'test: d', 'build: e', 'Merge x'),
    null
  );
  assert.equal(next('0.2.0'), null);
});

test('the CLI reads NUL-separated messages and prints the version', () => {
  const script = fileURLToPath(new URL('./nextVersion.mjs', import.meta.url));
  const run = (input) =>
    execFileSync('node', [script, '0.2.0'], { input, encoding: 'utf8' });
  assert.equal(run('docs: a\0fix: b\n\nbody\0'), '0.2.1');
  assert.equal(run('docs: a\0'), '');
});
