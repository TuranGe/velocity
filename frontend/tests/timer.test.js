import { test } from 'node:test';
import assert from 'node:assert/strict';
import './kit.js';
import { isFocus } from '../src/lib/utils/modes.js';
import { IS_FOCUS, MODES } from '../../backend/modes.js';

const { get } = await import('svelte/store');
const { timer } = await import('../src/lib/stores/timer.js');

/** A clock that the test moves. The timer hears of it once per step. */
function clock(t) {
  let now = 1e12;
  let beat;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(globalThis, 'setInterval', callback => { beat = callback; return 1; });
  t.mock.method(globalThis, 'clearInterval', () => { beat = null; });
  return (seconds, step = 1) => {
    for (let passed = 0; passed < seconds; passed += step) {
      now += step * 1000;
      beat?.();
    }
  };
}

test('the site and the server count the same modes', () => {
  assert.equal(IS_FOCUS, `mode IN (${MODES.filter(isFocus).map(mode => `'${mode}'`).join(',')})`);
});

test('the timer adds up focus time and leaves breaks out', t => {
  const pass = clock(t);
  const run = (mode, minutes) => {
    timer.setMode(mode);
    timer.start();
    pass(minutes * 60);
    const { completedSessions, totalFocusTime, status } = get(timer);
    return [completedSessions, totalFocusTime / 60, status];
  };
  assert.deepEqual(run('short-break', 5), [0, 0, 'completed']);
  assert.deepEqual(run('focus', 25), [1, 25, 'completed']);
  assert.deepEqual(run('long-break', 15), [1, 25, 'completed']);
  assert.deepEqual(run('custom', 25), [2, 50, 'completed']);
  assert.deepEqual(run('focus', 10), [2, 60, 'running']);
});

test('a long gap in the background does not count past the end', t => {
  const pass = clock(t);
  const before = get(timer).totalFocusTime;
  timer.setMode('focus');
  timer.start();
  pass(3 * 3600, 3 * 3600);
  assert.equal(get(timer).totalFocusTime - before, 1500);
  assert.deepEqual(get(timer).lastCompleted, { mode: 'focus', duration: 1500 });
});
