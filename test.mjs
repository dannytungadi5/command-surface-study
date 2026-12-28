import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, score, frecency, rank } from './rank.mjs';
import { createFocusStack } from './focus.mjs';
import { createStore } from './store.mjs';

const DAY = 86_400_000;

test('ranking: prefix and consecutive matches beat scattered ones', () => {
  assert.ok(score('cal', 'calendar') > score('cal', 'cascade lamp'));
});

test('ranking: a word-start match beats a mid-word match', () => {
  assert.ok(score('rec', 'voice recorder') > score('rec', 'precise'));
});

test('ranking: every token must match', () => {
  assert.notEqual(score('new file', 'New file command'), null);
  assert.equal(score('new zip', 'New file command'), null);
});

test('ranking: diacritics and case are folded', () => {
  assert.equal(normalize('  Café   Noir '), 'cafe noir');
  assert.notEqual(score('cafe', 'Café Noir'), null);
});

test('ranking: empty query falls back to frecency, then title', () => {
  const now = 1_000 * DAY;
  const items = [
    { title: 'Beta', count: 1, lastUsedAt: now },
    { title: 'Alpha', count: 5, lastUsedAt: now },
    { title: 'Gamma', count: 0, lastUsedAt: 0 },
  ];
  const out = rank(items, '', { now }).map((item) => item.title);
  assert.deepEqual(out, ['Alpha', 'Beta', 'Gamma']);
});

test('ranking: equal score and frecency resolve alphabetically, not by input order', () => {
  const now = 1_000 * DAY;
  const items = [
    { title: 'Zeta report', count: 2, lastUsedAt: now },
    { title: 'Alfa report', count: 2, lastUsedAt: now },
  ];
  const out = rank(items, 'report', { now }).map((item) => item.title);
  assert.deepEqual(out, ['Alfa report', 'Zeta report']);
});

test('ranking: frecency decays with a seven-day half-life', () => {
  const now = 1_000 * DAY;
  assert.equal(frecency({ count: 10, lastUsedAt: now }, now), 10);
  assert.equal(frecency({ count: 10, lastUsedAt: now - 14 * DAY }, now), 2.5);
  assert.equal(frecency({ count: 0, lastUsedAt: now }, now), 0);
});

test('ranking: a stale favourite loses to a fresh one with the same count', () => {
  const now = 1_000 * DAY;
  const items = [
    { title: 'Deploy logs', count: 4, lastUsedAt: now - 30 * DAY },
    { title: 'Deploy preview', count: 4, lastUsedAt: now },
  ];
  assert.equal(rank(items, 'deploy', { now })[0].title, 'Deploy preview');
});

test('ranking: limit caps results without reordering them', () => {
  const items = Array.from({ length: 500 }, (_, i) => ({ title: `Command ${i}`, count: 0 }));
  const full = rank(items, 'command', { now: 0 });
  const capped = rank(items, 'command', { now: 0, limit: 20 });
  assert.equal(capped.length, 20);
  assert.deepEqual(capped.map((i) => i.title), full.slice(0, 20).map((i) => i.title));
});

test('focus: Escape closes only at the root', () => {
  const stack = createFocusStack();
  assert.deepEqual(stack.handleKey('Escape'), { type: 'close' });
  assert.equal(stack.depth(), 1);
});

test('focus: frames pop in order and the parent selection survives', () => {
  const stack = createFocusStack();
  stack.setCount(5);
  stack.move(1);
  stack.move(1);
  assert.equal(stack.current().selection, 2);
  stack.push({ kind: 'command', focus: 'command' });
  stack.push({ kind: 'actions', focus: 'actions', count: 3 });
  assert.equal(stack.depth(), 3);
  assert.equal(stack.handleKey('Escape').focus, 'command');
  assert.equal(stack.handleKey('Escape').focus, 'search');
  assert.equal(stack.current().selection, 2);
});

test('focus: the action panel opens only from a command frame', () => {
  const stack = createFocusStack();
  assert.deepEqual(stack.handleKey('Mod+k'), { type: 'ignored' });
  stack.push({ kind: 'command', focus: 'command', actionCount: 3 });
  assert.equal(stack.depth(), 2);
  assert.equal(stack.handleKey('Mod+k').type, 'actions-open');
  assert.equal(stack.depth(), 3);
  assert.equal(stack.handleKey('Mod+k').type, 'actions-closed');
  assert.equal(stack.depth(), 2);
});

test('focus: Mod+Escape returns to the root from any depth', () => {
  const stack = createFocusStack();
  stack.push({ kind: 'command' });
  stack.push({ kind: 'actions', count: 2 });
  assert.equal(stack.handleKey('Mod+Escape').type, 'reset');
  assert.equal(stack.depth(), 1);
});

test('focus: selection is clamped when the list shrinks', () => {
  const stack = createFocusStack();
  stack.setCount(10);
  for (let i = 0; i < 9; i += 1) stack.handleKey('ArrowDown');
  assert.equal(stack.current().selection, 9);
  stack.setCount(3);
  assert.equal(stack.current().selection, 2);
});

test('focus: Tab cycles actions and Enter runs the focused one', () => {
  const stack = createFocusStack();
  stack.push({ kind: 'command', actionCount: 3 });
  stack.handleKey('Mod+k');
  assert.equal(stack.handleKey('Tab').actionIndex, 1);
  assert.equal(stack.handleKey('Tab').actionIndex, 2);
  assert.equal(stack.handleKey('Tab').actionIndex, 0);
  assert.deepEqual(stack.handleKey('Enter'), { type: 'run-action', actionIndex: 0 });
});

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
    map,
  };
}

const pushItem = (title) => ({
  kind: 'add',
  apply: (items) => [...items, { title }],
});

test('store: undo and redo restore both directions', () => {
  const store = createStore({ now: () => 0 });
  store.commit(pushItem('one'));
  store.commit({ kind: 'rename', apply: (items) => items.map((i) => ({ ...i, title: 'two' })) });
  assert.equal(store.items[0].title, 'two');
  assert.equal(store.undo(), true);
  assert.equal(store.items[0].title, 'one');
  assert.equal(store.redo(), true);
  assert.equal(store.items[0].title, 'two');
  assert.equal(store.redo(), false);
});

test('store: same-kind edits inside the window coalesce into one undo step', () => {
  let clock = 0;
  const store = createStore({ now: () => clock });
  store.commit({ kind: 'type', apply: () => [{ title: 'a' }] });
  clock = 100;
  store.commit({ kind: 'type', apply: () => [{ title: 'ab' }] });
  clock = 200;
  store.commit({ kind: 'type', apply: () => [{ title: 'abc' }] });
  assert.equal(store.undoDepth, 1);
  assert.equal(store.items[0].title, 'abc');
  store.undo();
  assert.deepEqual(store.items, []);
});

test('store: a different kind breaks the coalescing window', () => {
  let clock = 0;
  const store = createStore({ now: () => clock });
  store.commit({ kind: 'type', apply: () => [{ title: 'a' }] });
  clock = 50;
  store.commit({ kind: 'move', apply: () => [{ title: 'a' }, { title: 'b' }] });
  assert.equal(store.undoDepth, 2);
});

test('store: persist then load returns the same items', () => {
  const storage = memoryStorage();
  const a = createStore({ storage, now: () => 0 });
  a.commit(pushItem('one'));
  a.commit({ kind: 'rename', apply: () => [{ title: 'two' }] });
  assert.deepEqual(a.persist(), { persisted: true });
  const b = createStore({ storage, now: () => 0 });
  assert.deepEqual(b.load(), { ok: true, count: 1 });
  assert.deepEqual(b.items, [{ title: 'two' }]);
});

test('store: corrupt data is reported and does not poison the store', () => {
  const storage = memoryStorage();
  storage.setItem('clone:state:v1', '{not json');
  const store = createStore({ storage, now: () => 0 });
  assert.deepEqual(store.load(), { ok: false, reason: 'corrupt' });
  assert.deepEqual(store.items, []);
  store.commit(pushItem('after corrupt'));
  assert.equal(store.items.length, 1);
});

test('store: a different schema version is discarded, not merged', () => {
  const storage = memoryStorage();
  storage.setItem('clone:state:v1', JSON.stringify({ version: 99, items: [{ title: 'old' }] }));
  const store = createStore({ storage, now: () => 0 });
  assert.deepEqual(store.load(), { ok: false, reason: 'version', found: 99 });
  assert.deepEqual(store.items, []);
});

test('store: a quota failure keeps the in-memory state and reports it', () => {
  const storage = memoryStorage();
  storage.setItem = () => {
    const error = new Error('quota');
    error.name = 'QuotaExceededError';
    throw error;
  };
  const store = createStore({ storage, now: () => 0 });
  store.commit(pushItem('kept'));
  assert.deepEqual(store.persist(), { persisted: false, error: 'QuotaExceededError' });
  assert.deepEqual(store.items, [{ title: 'kept' }]);
});

import { createRunner } from './async.mjs';
import { createSession } from './session.mjs';

const tick = () => new Promise((resolve) => setImmediate(resolve));

test('async: progress is reported and clamped', async () => {
  const seen = [];
  const runner = createRunner({ onUpdate: (s) => seen.push(s.progress) });
  runner.start('index', async ({ progress }) => {
    progress(0.4);
    progress(1.7);
    progress(-2);
    return 'ok';
  });
  await tick();
  await tick();
  assert.deepEqual(seen, [0, 0.4, 1, 0, 1]);
  assert.equal(runner.state.status, 'done');
  assert.equal(runner.state.result, 'ok');
});

test('async: a cancel stops the state and the late result is ignored', async () => {
  const seen = [];
  const runner = createRunner({ onUpdate: (s) => seen.push(s.status) });
  let release;
  runner.start('slow', async ({ progress, isCancelled }) => {
    progress(0.2);
    await new Promise((resolve) => {
      release = resolve;
    });
    if (isCancelled()) return 'stale';
    progress(0.9);
    return 'fresh';
  });
  await tick();
  assert.equal(runner.cancel(), true);
  assert.equal(runner.state.status, 'cancelled');
  release();
  await tick();
  await tick();
  assert.equal(runner.state.status, 'cancelled');
  assert.equal(runner.state.result, null);
  assert.deepEqual(seen, ['running', 'running', 'cancelled']);
});

test('async: a failure is surfaced, not swallowed', async () => {
  const runner = createRunner();
  runner.start('broken', async () => {
    throw new Error('index unavailable');
  });
  await tick();
  await tick();
  assert.equal(runner.state.status, 'failed');
  assert.equal(runner.state.error, 'index unavailable');
});

test('async: starting a second command invalidates the first', async () => {
  const runner = createRunner();
  let releaseFirst;
  runner.start('first', async () => {
    await new Promise((resolve) => {
      releaseFirst = resolve;
    });
    return 'first result';
  });
  await tick();
  runner.start('second', async () => 'second result');
  await tick();
  await tick();
  assert.equal(runner.state.id, 'second');
  assert.equal(runner.state.result, 'second result');
  releaseFirst();
  await tick();
  await tick();
  assert.equal(runner.state.id, 'second');
  assert.equal(runner.state.result, 'second result');
});

test('async: cancel on an idle runner is a no-op', () => {
  const runner = createRunner();
  assert.equal(runner.cancel(), false);
  assert.equal(runner.state.status, 'idle');
});

test('session: undo returns focus to the root and never leaves a dead frame', () => {
  const focus = createFocusStack();
  focus.setCount(3);
  focus.push({ kind: 'command', focus: 'command' });
  focus.push({ kind: 'actions', focus: 'actions', count: 2 });
  const store = createStore({ now: () => 0 });
  const session = createSession({ store, focus });
  session.commit({ kind: 'add', apply: () => [{ title: 'kept' }] });
  assert.equal(focus.current().focus, 'actions');
  const result = session.undo();
  assert.equal(result.undone, true);
  assert.equal(result.focus, 'search');
  assert.equal(focus.depth(), 1);
  assert.deepEqual(store.items, []);
});
