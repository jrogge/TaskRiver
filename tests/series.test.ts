import { describe, expect, it } from 'vitest';
import {
  CoreError,
  DAY_MS,
  completeTask,
  createDailyTask,
  createEmptyData,
  editSeries,
  editTask,
  missedStats,
  progress,
  skipInstance,
  stopSeries,
  tickSeries,
} from '../src/core';
import type { AppData } from '../src/core';
import { at, clock } from './helpers';

const open = (d: AppData) => d.tasks.filter((t) => t.status === 'open');

describe('daily tasks', () => {
  it('creates a series and its current instance, due at the next due time', () => {
    const ctx = clock();
    // Dec 3 at 12:00, due daily at 21:00.
    const { data, series } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    expect(series.lastSpawnedDueAt).toBe(at(3, 21));
    expect(data.tasks).toHaveLength(1);
    const inst = data.tasks[0]!;
    expect(inst).toMatchObject({ seriesId: series.id, dueAt: at(3, 21), createdAt: at(2, 21), sprite: series.sprite });
    expect(progress(inst, at(3, 12))).toBeCloseTo(15 / 24);
  });

  it('created after today\'s due time, the first instance is due tomorrow', () => {
    const { data } = createDailyTask(createEmptyData(), clock()(at(3, 22)), { title: 'Meds', dueTime: '21:00' });
    expect(data.tasks[0]!.dueAt).toBe(at(4, 21));
  });

  it('rejects bad due times', () => {
    expect(() => createDailyTask(createEmptyData(), clock()(at(3, 12)), { title: 'x', dueTime: '25:00' })).toThrow(CoreError);
    expect(() => createDailyTask(createEmptyData(), clock()(at(3, 12)), { title: 'x', dueTime: '9pm' })).toThrow(CoreError);
  });

  it('spawns the next instance as the current one goes over the falls', () => {
    const ctx = clock();
    let { data } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = tickSeries(data, ctx(at(3, 20, 59)));
    expect(data.tasks).toHaveLength(1);
    data = tickSeries(data, ctx(at(3, 21)));
    expect(open(data).map((t) => t.dueAt)).toEqual([at(3, 21), at(4, 21)]);
  });

  it('an unfinished instance waits in the pool, then leaves quietly as missed', () => {
    const ctx = clock();
    let { data } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = tickSeries(data, ctx(at(4, 9))); // Dec 3's instance is overdue, in the pool
    expect(open(data)).toHaveLength(2);
    data = tickSeries(data, ctx(at(4, 21))); // Dec 4's comes due, Dec 3's is replaced
    const dec3 = data.tasks.find((t) => t.dueAt === at(3, 21))!;
    expect(dec3).toMatchObject({ status: 'missed', closedAt: at(4, 21) });
    expect(open(data).map((t) => t.dueAt)).toEqual([at(4, 21), at(5, 21)]);
  });

  it('completed instances stay done', () => {
    const ctx = clock();
    let { data } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = completeTask(data, ctx(at(3, 13)), data.tasks[0]!.id);
    data = tickSeries(data, ctx(at(6, 12)));
    expect(data.tasks[0]!.status).toBe('done');
  });

  it('after days away, shows only the current instances and records the rest as missed', () => {
    const ctx = clock();
    let { data, series } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00', trackMissed: true });
    data = tickSeries(data, ctx(at(10, 12))); // back a week later, at noon
    // Dec 9's instance is in the pool; Dec 10's is in the river.
    expect(open(data).map((t) => t.dueAt)).toEqual([at(9, 21), at(10, 21)]);
    // Dec 3 through Dec 8 were missed.
    expect(missedStats(data, series.id, at(10, 12))).toEqual({ total: 6, last30Days: 6 });
    // Running again changes nothing.
    expect(tickSeries(data, ctx(at(10, 12)))).toBe(data);
  });

  it('skipping does not count as missed and does not respawn the day', () => {
    const ctx = clock();
    let { data, series } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = skipInstance(data, ctx(at(3, 13)), data.tasks[0]!.id);
    data = tickSeries(data, ctx(at(3, 14)));
    expect(data.tasks).toHaveLength(1);
    expect(data.tasks[0]!.status).toBe('skipped');
    expect(missedStats(data, series.id, at(5, 0)).total).toBe(0);
  });

  it('counts only the last 30 days separately', () => {
    const ctx = clock();
    let { data, series } = createDailyTask(createEmptyData(), ctx(at(1, 12)), { title: 'Meds', dueTime: '21:00' });
    const later = Date.UTC(2027, 0, 15, 12); // Jan 15
    data = tickSeries(data, ctx(later));
    const stats = missedStats(data, series.id, later);
    expect(stats.total).toBe(44); // Dec 1 .. Jan 13 (Jan 14 still in the pool)
    expect(stats.last30Days).toBe(29); // Dec 16 .. Jan 13
  });

  it('editing the series renames open instances and moves the current one to the new time', () => {
    const ctx = clock();
    let { data, series } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = editSeries(data, ctx(at(3, 13)), series.id, { title: 'Vitamins', dueTime: '18:00' });
    expect(open(data)).toHaveLength(1);
    expect(open(data)[0]).toMatchObject({ title: 'Vitamins', dueAt: at(3, 18), createdAt: at(2, 18) });
    data = tickSeries(data, ctx(at(3, 18)));
    expect(open(data).map((t) => t.dueAt)).toEqual([at(3, 18), at(4, 18)]);
  });

  it('daily instances have no flow time to edit', () => {
    const ctx = clock();
    const { data } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    expect(() => editTask(data, ctx(at(3, 12)), data.tasks[0]!.id, { flowDays: 3 })).toThrow(CoreError);
    expect(() => editTask(data, ctx(at(3, 12)), data.tasks[0]!.id, { leftDays: 0.1 })).toThrow(CoreError);
  });

  it('stopping removes open instances, keeps history, and spawns nothing more', () => {
    const ctx = clock();
    let { data, series } = createDailyTask(createEmptyData(), ctx(at(3, 12)), { title: 'Meds', dueTime: '21:00' });
    data = tickSeries(data, ctx(at(5, 12))); // Dec 3 missed, Dec 4 in pool, Dec 5 in river
    data = stopSeries(data, ctx(at(5, 12)), series.id);
    expect(open(data)).toHaveLength(0);
    expect(data.tasks.filter((t) => t.status === 'missed')).toHaveLength(1);
    data = tickSeries(data, ctx(at(5, 12) + 10 * DAY_MS));
    expect(open(data)).toHaveLength(0);
  });
});
