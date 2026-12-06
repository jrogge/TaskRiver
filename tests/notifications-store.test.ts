import { describe, expect, it } from 'vitest';
import {
  CoreError,
  DAY_MS,
  HOUR_MS,
  MemoryStorage,
  Store,
  createDailyTask,
  createEmptyData,
  createTask,
  deserialize,
  ensureGroup,
  formatDueRelative,
  pendingNotifications,
  planNotifications,
  serialize,
} from '../src/core';
import type { Clock } from '../src/core';
import { T0, at, clock } from './helpers';

describe('notifications', () => {
  function oneTask(flowDays = 4) {
    return createTask(createEmptyData(), clock()(T0), { title: 'Draft', flowDays });
  }

  it('sends "nearing" at 75% and "over the falls" at the due time, once each', () => {
    let { data } = oneTask(4);
    expect(pendingNotifications(data, T0 + 3 * DAY_MS - 1)).toEqual([]);

    let plan = planNotifications(data, T0 + 3 * DAY_MS, T0);
    expect(plan.messages).toEqual([{ title: 'Nearing the falls', body: 'Draft (due in 1 day)', taskIds: [data.tasks[0]!.id] }]);
    data = plan.data;
    expect(planNotifications(data, T0 + 3 * DAY_MS + HOUR_MS, T0).messages).toEqual([]);

    plan = planNotifications(data, T0 + 4 * DAY_MS, T0);
    expect(plan.messages.map((m) => m.title)).toEqual(['Over the falls']);
    data = plan.data;
    expect(planNotifications(data, T0 + 5 * DAY_MS, T0).messages).toEqual([]);
  });

  it('skips "nearing" when the task is already due', () => {
    const { data } = oneTask(1);
    const plan = planNotifications(data, T0 + 2 * DAY_MS, T0);
    expect(plan.messages.map((m) => m.title)).toEqual(['Over the falls']);
    expect(plan.data.tasks[0]!.notified.sort()).toEqual(['due', 'soon']);
  });

  it('groups what happened while the app was closed into one message', () => {
    const ctx = clock();
    let data = createEmptyData();
    for (const [title, days] of [['a', 1], ['b', 2], ['c', 8]] as const) {
      data = createTask(data, ctx(T0), { title, flowDays: days }).data;
    }
    // Launched 7 days later: a and b went over the falls, c (8 days) passed 75% at day 6.
    const launch = T0 + 7 * DAY_MS;
    const plan = planNotifications(data, launch, launch);
    expect(plan.messages).toEqual([
      { title: 'While you were away', body: '2 tasks went over the falls and 1 is nearing them', taskIds: expect.any(Array) },
    ]);
  });

  it('marks but does not send when notifications are off', () => {
    let { data } = oneTask(1);
    data = { ...data, settings: { ...data.settings, notifications: false } };
    const plan = planNotifications(data, T0 + 2 * DAY_MS, T0);
    expect(plan.messages).toEqual([]);
    expect(plan.data.tasks[0]!.notified).toContain('due');
  });

  it('formats relative due times', () => {
    expect(formatDueRelative(T0 + 2 * DAY_MS, T0)).toBe('in 2 days');
    expect(formatDueRelative(T0 + 6 * HOUR_MS, T0)).toBe('in 6 hours');
    expect(formatDueRelative(T0 + 30_000, T0)).toBe('now');
    expect(formatDueRelative(T0 - 3 * DAY_MS, T0)).toBe('3 days late');
    expect(formatDueRelative(T0 + 1.5 * DAY_MS, T0)).toBe('in 1.5 days');
  });
});

describe('persistence', () => {
  it('round-trips everything', () => {
    const ctx = clock();
    const g = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    let data = createTask(g.data, ctx(T0), { title: 'a', flowDays: 2, groupId: g.group.id }).data;
    data = createDailyTask(data, ctx(T0), { title: 'Meds', dueTime: '21:00', trackMissed: true }).data;
    expect(deserialize(serialize(data))).toEqual(data);
  });

  it('rejects damaged or foreign files', () => {
    expect(() => deserialize('not json')).toThrow(CoreError);
    expect(() => deserialize('[]')).toThrow(CoreError);
    expect(() => deserialize('{"tasks": []}')).toThrow(CoreError);
    expect(() => deserialize('{"version": 99}')).toThrow(/newer version/);
    expect(() => deserialize('{"version": 1, "tasks": [{"id": 5}]}')).toThrow(CoreError);
  });

  it('fills in missing optional sections', () => {
    const d = deserialize('{"version": 1, "tasks": []}');
    expect(d.filter.groupIds).toEqual([]);
    expect(d.settings.notifications).toBe(true);
  });
});

describe('Store', () => {
  function fakeClock(start: number): Clock & { t: number } {
    let n = 0;
    return { t: start, now() { return this.t; }, newId: () => `s${++n}`, random: () => 0.5 };
  }

  it('starts empty, saves every change, and reloads', async () => {
    const storage = new MemoryStorage();
    const c = fakeClock(at(3, 12));
    const store = new Store(storage, c);
    await store.load();
    let changes = 0;
    store.subscribe(() => changes++);
    store.update((d, ctx) => createTask(d, ctx, { title: 'a', flowDays: 1 }).data);
    await store.flush();
    expect(changes).toBe(1);

    const again = new Store(storage, c);
    await again.load();
    expect(again.data.tasks.map((t) => t.title)).toEqual(['a']);
  });

  it('brings daily tasks up to date on load and tick, returning notifications', async () => {
    const storage = new MemoryStorage();
    const c = fakeClock(at(3, 12));
    const store = new Store(storage, c);
    await store.load();
    store.update((d, ctx) => createDailyTask(d, ctx, { title: 'Meds', dueTime: '21:00' }).data);

    c.t = at(3, 15); // 75% of the way
    expect(store.tick().map((m) => m.title)).toEqual(['Nearing the falls']);
    expect(store.tick()).toEqual([]);

    c.t = at(3, 21);
    expect(store.tick().map((m) => m.title)).toEqual(['Over the falls']);
    expect(store.data.tasks.filter((t) => t.status === 'open')).toHaveLength(2);
  });

  it('does not save when nothing changed', async () => {
    const storage = new MemoryStorage();
    let writes = 0;
    const counting = { read: () => storage.read(), write: async (t: string) => { writes++; await storage.write(t); } };
    const store = new Store(counting, fakeClock(T0));
    await store.load();
    store.tick();
    store.tick();
    await store.flush();
    expect(writes).toBe(0);
  });

  it('refuses to load a damaged file rather than overwrite it', async () => {
    const store = new Store(new MemoryStorage('{oops'), fakeClock(T0));
    await expect(store.load()).rejects.toThrow(CoreError);
  });
});
