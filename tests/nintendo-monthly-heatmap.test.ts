import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NINTENDO_HEATMAP_MIN_MONTH,
  buildNintendoMonthCalendar,
  clampNintendoMonth,
  currentMonthInShanghai,
  shiftNintendoMonth,
  summarizeNintendoMonth
} from '../src/nintendo-monthly-heatmap.ts';

const empty = { activity: [], coverageDates: [], today: '2026-12-08' };

test('the calendar always renders every date in a full natural month, Monday first', () => {
  const november = buildNintendoMonthCalendar('2026-11', empty);
  const novemberDays = november.filter(cell => cell.kind === 'day');
  assert.equal(novemberDays.length, 30);
  assert.equal(november[0].kind, 'blank');
  assert.equal(november.filter(cell => cell.kind === 'blank').length, 12);
  assert.equal(november.length, 42);

  const december = buildNintendoMonthCalendar('2026-12', empty);
  assert.equal(december.filter(cell => cell.kind === 'day').length, 31);
  assert.equal(december.length, 42);
  assert.equal(december.filter(cell => cell.kind === 'blank').length, 11);
  assert.equal(november.length, december.length, 'Five- and six-week months reserve the same six calendar rows');
});

test('the earliest month is January 2026 and month navigation is clamped', () => {
  assert.equal(NINTENDO_HEATMAP_MIN_MONTH, '2026-01');
  assert.equal(shiftNintendoMonth('2026-11', -1), '2026-10');
  assert.equal(clampNintendoMonth('2025-12', '2026-12'), '2026-01');
  assert.equal(clampNintendoMonth('2027-01', '2026-12'), '2026-12');
  assert.equal(shiftNintendoMonth('2026-12', 1), '2027-01');
});

test('leap-year February contains 29 days and complete calendar weeks', () => {
  const cells = buildNintendoMonthCalendar('2028-02', { ...empty, today: '2028-02-29' });
  assert.equal(cells.filter(cell => cell.kind === 'day').length, 29);
  assert.equal(cells.length % 7, 0);
});

test('covered dates without a game entry differ from dates outside API coverage', () => {
  const cells = buildNintendoMonthCalendar('2026-12', {
    today: '2026-12-08',
    activity: [{ date: '2026-12-03', minutes: 60 }],
    coverageDates: ['2026-12-02', '2026-12-03', '2026-12-04']
  });
  const byDate = new Map(cells.filter(cell => cell.kind === 'day').map(cell => [cell.date, cell]));
  assert.equal(byDate.get('2026-12-02')?.state, 'no-play');
  assert.equal(byDate.get('2026-12-03')?.state, 'activity');
  assert.equal(byDate.get('2026-12-04')?.state, 'no-play');
  assert.equal(byDate.get('2026-12-05')?.state, 'unknown');
  assert.equal(byDate.get('2026-12-09')?.state, 'future');
});

test('every date remains present when a month has no daily activity or coverage', () => {
  const cells = buildNintendoMonthCalendar('2026-11', empty);
  assert.equal(cells.filter(cell => cell.kind === 'day').length, 30);
  assert.ok(cells.filter(cell => cell.kind === 'day').every(cell => cell.state === 'unknown'));
  assert.deepEqual(summarizeNintendoMonth('2026-11', [], []), {
    hasCoverage: false,
    recordedMinutes: 0,
    activeDays: 0,
    coveredDays: 0
  });
});

test('monthly totals count only recorded daily activity and retain confirmed zero-play months', () => {
  assert.deepEqual(summarizeNintendoMonth('2026-12', [], ['2026-12-02', '2026-12-03']), {
    hasCoverage: true,
    recordedMinutes: 0,
    activeDays: 0,
    coveredDays: 2
  });
  assert.deepEqual(summarizeNintendoMonth('2026-12', [
    { date: '2026-12-02', minutes: 30 },
    { date: '2026-12-02', minutes: 15 },
    { date: '2026-12-04', minutes: 90 }
  ], ['2026-12-02', '2026-12-04']), {
    hasCoverage: true,
    recordedMinutes: 135,
    activeDays: 2,
    coveredDays: 2
  });
});

test('heat levels follow the four fixed daily-playtime thresholds from the Switch detail design', () => {
  const cells = buildNintendoMonthCalendar('2026-12', {
    today: '2026-12-08',
    activity: [
      { date: '2026-12-02', minutes: 84 },
      { date: '2026-12-03', minutes: 90 },
      { date: '2026-12-04', minutes: 132 },
      { date: '2026-12-05', minutes: 162 }
    ],
    coverageDates: []
  });
  const byDate = new Map(cells.filter(cell => cell.kind === 'day').map(cell => [cell.date, cell]));
  assert.deepEqual([
    byDate.get('2026-12-02')?.level,
    byDate.get('2026-12-03')?.level,
    byDate.get('2026-12-04')?.level,
    byDate.get('2026-12-05')?.level
  ], [1, 2, 3, 4]);
});

test('the active month follows the Shanghai calendar date', () => {
  assert.equal(currentMonthInShanghai(new Date('2026-12-07T16:30:00.000Z')), '2026-12');
  assert.equal(currentMonthInShanghai(new Date('2026-10-31T16:30:00.000Z')), '2026-11');
});
