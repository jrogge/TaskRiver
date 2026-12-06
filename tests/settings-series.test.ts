import { describe, expect, it } from 'vitest';
import { CoreError, createDailyTask, createEmptyData, deserialize, findSeries, planNotifications, serialize, setSettings, createTask } from '../src/core';
import { DAY_MS } from '../src/core';
import { T0, clock } from './helpers';

describe('setSettings', () => {
  it('changes one setting and keeps the other', () => {
    const data = createEmptyData();
    const off = setSettings(data, { notifications: false });
    expect(off.settings).toEqual({ notifications: false, launchAtLogin: true });
    expect(setSettings(off, { launchAtLogin: false }).settings).toEqual({ notifications: false, launchAtLogin: false });
  });

  it('returns the same data when nothing changes, so nothing is saved', () => {
    const data = createEmptyData();
    expect(setSettings(data, { notifications: true })).toBe(data);
  });

  it('is remembered between launches', () => {
    const data = setSettings(createEmptyData(), { notifications: false, launchAtLogin: false });
    expect(deserialize(serialize(data)).settings).toEqual({ notifications: false, launchAtLogin: false });
  });

  it('with notifications off, sends nothing but still marks tasks so none arrive late', () => {
    const ctx = clock();
    const made = createTask(createEmptyData(), ctx(T0), { title: 'Call', flowDays: 1 });
    const off = setSettings(made.data, { notifications: false });
    const plan = planNotifications(off, T0 + 2 * DAY_MS, T0);
    expect(plan.messages).toEqual([]);
    expect(plan.data.tasks[0]!.notified).toContain('due');
  });
});

describe('findSeries', () => {
  it('finds a series by id and refuses an unknown one', () => {
    const ctx = clock();
    const made = createDailyTask(createEmptyData(), ctx(T0), { title: 'Meds', dueTime: '21:00' });
    expect(findSeries(made.data, made.series.id).title).toBe('Meds');
    expect(() => findSeries(made.data, 'missing')).toThrow(CoreError);
  });
});
