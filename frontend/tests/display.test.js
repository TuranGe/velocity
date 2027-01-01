import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counterDigits, plural, rankMessage, rulerScale, sessionDate } from '../src/lib/utils/display.js';
import { computeWeeklyStats } from '../src/lib/utils/weeklyStats.js';

test('the ruler stays readable and always covers the longest bar', () => {
  for (const hours of [0.01, 0.3, 1, 5.8, 7, 14.2, 99.9, 900, 12345.6]) {
    const { max, ticks } = rulerScale(hours);
    assert.ok(max >= hours, `${hours} h fits in ${max}`);
    assert.ok(ticks.length >= 3 && ticks.length <= 7, `${hours} h has ${ticks.length} ticks`);
    assert.equal(ticks[0], 0);
    assert.ok(ticks.every(tick => String(tick).length <= 5), ticks.join());
  }
});

test('the ruler has a scale without any hours', () => {
  for (const hours of [0, NaN, undefined]) assert.equal(rulerScale(hours).max, 1);
});

test('the rank message follows the sessions that decide the rank', () => {
  const at = (rank, sessions) => ({ rank, sessions });
  assert.equal(rankMessage(at(9, 12), at(8, 15)), "You're 3 sessions behind 8th place.");
  assert.equal(rankMessage(at(2, 4), at(1, 5)), "You're 1 session behind 1st place.");
  assert.equal(rankMessage(at(12, 4), at(11, 4)), "You're tied with 11th place on sessions.");
  assert.equal(rankMessage(at(1, 20)), "You're in first place.");
  assert.equal(rankMessage({ rank: null, sessions: 0 }), 'Finish a focus session to get on the board.');
});

test('the rank message stays empty when the distance is unknown', () => {
  assert.equal(rankMessage(undefined), '');
  assert.equal(rankMessage({ rank: 40, sessions: 2 }), '');
  assert.equal(rankMessage({ rank: 40, sessions: 2 }, { rank: 15, sessions: 9 }), '');
});

test('session dates name today and yesterday, and the year only when it differs', () => {
  const now = new Date(2027, 0, 1, 18, 0);
  const at = (...parts) => sessionDate(new Date(...parts).getTime() / 1000, now);
  assert.equal(at(2027, 0, 1, 0, 5), 'Today, 00:05');
  assert.equal(at(2026, 11, 31, 16, 20), 'Yesterday, 16:20');
  assert.equal(at(2026, 11, 28, 9, 7), 'Dec 28, 2026, 09:07');
  assert.equal(sessionDate(new Date(2027, 2, 3, 14, 12).getTime() / 1000, new Date(2027, 2, 9)), 'Mar 3, 14:12');
});

test('counters keep their width and grow when they have to', () => {
  assert.deepEqual(counterDigits(38, 3), ['0', '3', '8']);
  assert.equal(counterDigits(123456, 5).length, 6);
});

test('only one of something is singular', () => {
  assert.deepEqual([0, 1, 2].map(n => plural(n, 'day')), ['days', 'day', 'days']);
});

test('the last seven days end today with English day names', () => {
  const week = computeWeeklyStats([{ sessions: 1, total_seconds: 1500 }, {}, {}, {}, {}, {}, { sessions: 2, total_seconds: 3000 }]);
  assert.equal(week.totalMinutes, 75);
  assert.equal(week.totalSessions, 3);
  assert.deepEqual(week.chartDays.map(day => day.isToday), [false, false, false, false, false, false, true]);
  assert.equal(week.chartDays[6].label, new Date().toLocaleDateString('en-US', { weekday: 'short' }));
});
