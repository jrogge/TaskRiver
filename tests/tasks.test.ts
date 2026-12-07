import { describe, expect, it } from 'vitest';
import {
  CoreError,
  DAY_MS,
  HOUR_MS,
  completeTask,
  createEmptyData,
  createTask,
  deleteTask,
  editTask,
  ensureGroup,
  flowDays,
  isOverdue,
  progress,
  reopenTask,
} from '../src/core';
import { T0, clock } from './helpers';

describe('progress', () => {
  const task = { createdAt: T0, dueAt: T0 + 4 * DAY_MS };
  it('is 0 at creation, 1 at the due time, linear between', () => {
    expect(progress(task, T0)).toBe(0);
    expect(progress(task, T0 + DAY_MS)).toBe(0.25);
    expect(progress(task, T0 + 4 * DAY_MS)).toBe(1);
  });
  it('is clamped', () => {
    expect(progress(task, T0 - DAY_MS)).toBe(0);
    expect(progress(task, T0 + 10 * DAY_MS)).toBe(1);
  });
  it('knows when a task is overdue', () => {
    expect(isOverdue(task, T0 + 4 * DAY_MS - 1)).toBe(false);
    expect(isOverdue(task, T0 + 4 * DAY_MS)).toBe(true);
  });
});

describe('tasks', () => {
  it('creates a task with a due time flow days after now', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: '  Write   intro ', flowDays: 3 });
    expect(task.title).toBe('Write intro');
    expect(task.dueAt).toBe(T0 + 3 * DAY_MS);
    expect(task.status).toBe('open');
    expect(task.lane).toBeGreaterThanOrEqual(0.15);
    expect(task.lane).toBeLessThanOrEqual(0.85);
    expect(data.tasks).toHaveLength(1);
  });

  it('accepts fractional days', () => {
    const { task } = createTask(createEmptyData(), clock()(T0), { title: 'a', flowDays: 0.25 });
    expect(task.dueAt - task.createdAt).toBe(6 * HOUR_MS);
  });

  it('rejects bad input', () => {
    const d = createEmptyData();
    const ctx = clock()(T0);
    expect(() => createTask(d, ctx, { title: '   ', flowDays: 1 })).toThrow(CoreError);
    expect(() => createTask(d, ctx, { title: 'a', flowDays: 0 })).toThrow(CoreError);
    expect(() => createTask(d, ctx, { title: 'a', flowDays: Number.NaN })).toThrow(CoreError);
    expect(() => createTask(d, ctx, { title: 'a', flowDays: 1, groupId: 'nope' })).toThrow(CoreError);
  });

  it('completes and undoes', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 1 });
    const done = completeTask(data, ctx(T0 + HOUR_MS), task.id);
    expect(done.tasks[0]).toMatchObject({ status: 'done', closedAt: T0 + HOUR_MS });
    expect(() => completeTask(done, ctx(T0), task.id)).toThrow(CoreError);
    const undone = reopenTask(done, task.id);
    expect(undone.tasks[0]).toMatchObject({ status: 'open', closedAt: null });
  });

  it('edits flow days from the original creation time', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 2 });
    const edited = editTask(data, ctx(T0 + DAY_MS), task.id, { flowDays: 10, title: 'b' });
    expect(edited.tasks[0]!.dueAt).toBe(T0 + 10 * DAY_MS);
    expect(flowDays(edited.tasks[0]!)).toBe(10);
    expect(edited.tasks[0]!.title).toBe('b');
  });

  it('sets the time left, keeping the length of the trip', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 4 });
    const now = T0 + DAY_MS;
    const t = editTask(data, ctx(now), task.id, { leftDays: 1 + 6 / 24 }).tasks[0]!;
    expect(t.dueAt).toBe(now + DAY_MS + 6 * HOUR_MS);
    expect(flowDays(t)).toBe(4);
    expect(progress(t, now)).toBeCloseTo(1 - 30 / 96, 9);
  });

  it('sets the whole trip and the time left together', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 4 });
    const now = T0 + DAY_MS;
    const t = editTask(data, ctx(now), task.id, { flowDays: 10, leftDays: 2.5 }).tasks[0]!;
    expect(t.dueAt).toBe(now + 2.5 * DAY_MS);
    expect(t.createdAt).toBe(t.dueAt - 10 * DAY_MS);
    expect(progress(t, now)).toBeCloseTo(0.75, 9);
  });

  it('can keep an overdue task overdue while changing its trip', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 1 });
    const now = T0 + 3 * DAY_MS;
    const t = editTask(data, ctx(now), task.id, { flowDays: 5, leftDays: (task.dueAt - now) / DAY_MS }).tasks[0]!;
    expect(t.dueAt).toBe(task.dueAt);
    expect(flowDays(t)).toBe(5);
  });

  it('refuses more time left than the whole trip, and time edits on daily tasks', () => {
    const ctx = clock();
    const { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 2 });
    expect(() => editTask(data, ctx(T0), task.id, { leftDays: 3 })).toThrow(/more than the whole trip/);
    expect(() => editTask(data, ctx(T0), task.id, { flowDays: 1, leftDays: 1.5 })).toThrow(/more than the whole trip/);
    expect(() => editTask(data, ctx(T0), task.id, { leftDays: Number.NaN })).toThrow(CoreError);
    expect(editTask(data, ctx(T0), task.id, { flowDays: 3, leftDays: 3 }).tasks[0]!.dueAt).toBe(T0 + 3 * DAY_MS);
  });

  it('forgets notifications that are back in the future after an edit', () => {
    const ctx = clock();
    let { data, task } = createTask(createEmptyData(), ctx(T0), { title: 'a', flowDays: 1 });
    data = { ...data, tasks: data.tasks.map((t) => ({ ...t, notified: ['soon', 'due'] as ('soon' | 'due')[] })) };
    const edited = editTask(data, ctx(T0 + 2 * DAY_MS), task.id, { flowDays: 10 });
    expect(edited.tasks[0]!.notified).toEqual([]);
  });

  it('moves a task between groups and deletes it', () => {
    const ctx = clock();
    const g = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    const { data, task } = createTask(g.data, ctx(T0), { title: 'a', flowDays: 1, groupId: g.group.id });
    const ungrouped = editTask(data, ctx(T0), task.id, { groupId: null });
    expect(ungrouped.tasks[0]!.groupId).toBeNull();
    expect(deleteTask(ungrouped, task.id).tasks).toHaveLength(0);
    expect(() => deleteTask(ungrouped, 'nope')).toThrow(CoreError);
  });
});
