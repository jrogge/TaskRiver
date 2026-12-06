// Daily tasks across daylight-saving changes, where a day is 23 or 25 hours long.
// Vitest runs each test file in its own process, so changing TZ here doesn't affect other files.
import { beforeAll, describe, expect, it } from 'vitest';
import { HOUR_MS, createDailyTask, createEmptyData, tickSeries } from '../src/core';
import { clock } from './helpers';

beforeAll(() => {
  process.env.TZ = 'America/Los_Angeles';
  // Make sure the time zone really changed, or these tests would prove nothing.
  expect(new Date('2027-01-01T00:00:00Z').getTimezoneOffset()).toBe(480);
});

function walk(startIso: string, days: number) {
  const ctx = clock();
  const start = Date.parse(startIso);
  let { data } = createDailyTask(createEmptyData(), ctx(start), { title: 'Meds', dueTime: '21:00' });
  for (let t = start; t <= start + days * 24 * HOUR_MS; t += 15 * 60_000) {
    data = tickSeries(data, ctx(t));
    const inRiver = data.tasks.filter((x) => x.status === 'open' && x.dueAt > t);
    expect(inRiver.length).toBeLessThanOrEqual(1);
  }
  return data.tasks.map((x) => new Date(x.dueAt));
}

describe('daylight saving', () => {
  it('keeps the 9 pm due time through spring forward (Mar 14, 2027)', () => {
    const dues = walk('2027-03-12T12:00:00-08:00', 5);
    expect(dues.length).toBe(6);
    for (const d of dues) expect([d.getHours(), d.getMinutes()]).toEqual([21, 0]);
    expect(new Set(dues.map((d) => d.getDate())).size).toBe(dues.length);
  });

  it('keeps the 9 pm due time through fall back (Nov 7, 2027)', () => {
    const dues = walk('2027-11-05T12:00:00-07:00', 5);
    expect(dues.length).toBe(6);
    for (const d of dues) expect([d.getHours(), d.getMinutes()]).toEqual([21, 0]);
    expect(new Set(dues.map((d) => d.getDate())).size).toBe(dues.length);
  });
});
