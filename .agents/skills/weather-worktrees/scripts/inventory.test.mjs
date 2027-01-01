import assert from 'node:assert/strict';
import test from 'node:test';
import { classify, dependencies, parseTrees } from './inventory.mjs';

const clean = { status: 'clean', branch: 'codex/map', head: 'abc', ahead: 1 };
const merged = { number: 42, headRefName: clean.branch, headRefOid: clean.head, state: 'MERGED', baseRefName: 'main' };

test('preserves whitespace in paths, bare flags and reasons in porcelain -z', () => {
  const [first, second] = parseTrees('worktree /project\0HEAD abc\0branch refs/heads/main\0\0' +
    'worktree /a b\nc\0HEAD def\0detached\0locked\0prunable reason\0\0');
  assert.equal(first.primary, true);
  assert.equal(first.branch, 'main');
  assert.equal(second.path, '/a b\nc');
  assert.equal(second.branch, undefined);
  assert.ok(second.locked && second.prunable && !second.primary);
});

test('reviews an integrated head or a verified squash merge only', () => {
  assert.equal(classify({ ...clean, ahead: 0 }, []).action, 'review');
  assert.equal(classify({ ...clean }, [merged]).action, 'review');
  for (const change of [{ headRefOid: 'older' }, { baseRefName: 'other' }, { headRefName: 'different' }]) {
    assert.equal(classify({ ...clean }, [{ ...merged, ...change }]).action, 'keep');
  }
});

test('protects ambiguous and active work even with a matching merge', () => {
  for (const change of [{ primary: true }, { current: true }, { locked: true }, { branch: undefined },
    { branch: 'main' }, { status: 'dirty' }, { ignored: true, locked: true }, { status: 'unknown' }, { ahead: null }]) {
    assert.equal(classify({ ...clean, ahead: 0, ...change }, [merged]).action, 'keep');
  }
  assert.equal(classify({ ...clean, ahead: 0 }, undefined).action, 'keep');
  const open = { ...merged, state: 'OPEN', headRefOid: 'newer' };
  assert.equal(classify({ ...clean }, [merged, open]).action, 'keep');
});

test('separates missing registrations from existing checkouts', () => {
  const missing = { ...clean, status: 'missing', prunable: true };
  assert.equal(classify(missing, []).action, 'inspect metadata');
  assert.equal(classify({ ...missing, locked: true }, []).action, 'keep');
  assert.equal(classify({ ...missing, prunable: false }, []).action, 'keep');
});

test('isolates ignored data for manual inspection only on otherwise integrated trees', () => {
  const tree = { ...clean, ignored: true };
  assert.equal(classify(tree, [merged]).action, 'inspect ignored');
  assert.equal(classify(tree, []).action, 'keep');
});

test('protects shared dependencies and nested checkouts without matching sibling prefixes', () => {
  const paths = ['/a', '/a-old', '/parent', '/parent/child'];
  const trees = paths.map(path => ({ ...clean, path }));
  const results = dependencies(trees, tree => tree.path === '/a' ? ['/a-old/node_modules'] : []);
  assert.deepEqual(results.map(tree => tree.usedBy), [[], ['/a'], ['/parent/child'], []]);
  assert.equal(classify(results[1], [merged]).action, 'keep');
  assert.equal(classify(results[0], [merged]).action, 'review');
  assert.equal(classify(dependencies(trees, () => null)[0], [merged]).action, 'keep');
});
