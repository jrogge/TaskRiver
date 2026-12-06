import { describe, expect, it } from 'vitest';
import {
  CoreError,
  DAY_MS,
  clearFilter,
  createEmptyData,
  createTask,
  completeTask,
  deleteGroup,
  deserialize,
  ensureGroup,
  isFilterActive,
  renameGroup,
  serialize,
  setFilter,
  visibleTasks,
} from '../src/core';
import type { AppData, Filter } from '../src/core';
import { T0, clock } from './helpers';

describe('groups', () => {
  it('reuses a group by name, case-insensitively', () => {
    const ctx = clock();
    const a = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    const b = ensureGroup(a.data, ctx(T0), ' paper ');
    expect(b.group.id).toBe(a.group.id);
    expect(b.data.groups).toHaveLength(1);
  });

  it('assigns distinct colors until the palette runs out', () => {
    const ctx = clock();
    let d = createEmptyData();
    for (let i = 0; i < 8; i++) d = ensureGroup(d, ctx(T0), `g${i}`).data;
    expect(new Set(d.groups.map((g) => g.color)).size).toBe(8);
  });

  it('renames, refusing duplicates', () => {
    const ctx = clock();
    const a = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    const b = ensureGroup(a.data, ctx(T0), 'Taxes');
    expect(renameGroup(b.data, a.group.id, 'Thesis').groups[0]!.name).toBe('Thesis');
    expect(() => renameGroup(b.data, a.group.id, 'taxes')).toThrow(CoreError);
  });

  it('deleting a group keeps its tasks, ungrouped, and removes it from the filter', () => {
    const ctx = clock();
    const g = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    let { data } = createTask(g.data, ctx(T0), { title: 'a', flowDays: 1, groupId: g.group.id });
    data = setFilter(data, { groupIds: [g.group.id], includeUngrouped: false, dueWithinDays: null, minProgress: null });
    const after = deleteGroup(data, g.group.id);
    expect(after.groups).toHaveLength(0);
    expect(after.tasks[0]!.groupId).toBeNull();
    expect(after.filter.groupIds).toEqual([]);
  });
});

describe('filters', () => {
  // Paper: p1 (1 day), p2 (10 days). Taxes: t1 (4 days). Ungrouped: u1 (2 days), all created at T0.
  function fixture(): { data: AppData; ids: Record<string, string> } {
    const ctx = clock();
    const paper = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    const taxes = ensureGroup(paper.data, ctx(T0), 'Taxes');
    let data = taxes.data;
    const ids: Record<string, string> = { paper: paper.group.id, taxes: taxes.group.id };
    const add = (key: string, flowDays: number, groupId: string | null) => {
      const r = createTask(data, ctx(T0), { title: key, flowDays, groupId });
      data = r.data;
      ids[key] = r.task.id;
    };
    add('p1', 1, ids.paper!);
    add('p2', 10, ids.paper!);
    add('t1', 4, ids.taxes!);
    add('u1', 2, null);
    return { data, ids };
  }
  const titles = (data: AppData, now: number) => visibleTasks(data, now).map((t) => t.title).sort();
  const f = (p: Partial<Filter>): Filter => ({ groupIds: [], includeUngrouped: false, dueWithinDays: null, minProgress: null, ...p });

  it('shows every open task with an empty filter', () => {
    const { data } = fixture();
    expect(isFilterActive(data.filter)).toBe(false);
    expect(titles(data, T0)).toEqual(['p1', 'p2', 't1', 'u1']);
  });

  it('ORs groups together', () => {
    const { data, ids } = fixture();
    expect(titles(setFilter(data, f({ groupIds: [ids.paper!] })), T0)).toEqual(['p1', 'p2']);
    expect(titles(setFilter(data, f({ groupIds: [ids.paper!, ids.taxes!] })), T0)).toEqual(['p1', 'p2', 't1']);
    expect(titles(setFilter(data, f({ groupIds: [ids.taxes!], includeUngrouped: true })), T0)).toEqual(['t1', 'u1']);
  });

  it('filters by due within X days, always including overdue tasks', () => {
    const { data } = fixture();
    const d = setFilter(data, f({ dueWithinDays: 2 }));
    expect(titles(d, T0)).toEqual(['p1', 'u1']);
    // Three days later p1 and u1 are overdue, t1 is due in 1 day.
    expect(titles(d, T0 + 3 * DAY_MS)).toEqual(['p1', 't1', 'u1']);
  });

  it('filters by distance down river', () => {
    const { data } = fixture();
    const d = setFilter(data, f({ minProgress: 0.5 }));
    // At T0 + 1 day: p1 100%, u1 50%, t1 25%, p2 10%.
    expect(titles(d, T0 + DAY_MS)).toEqual(['p1', 'u1']);
  });

  it('ANDs different kinds of condition', () => {
    const { data, ids } = fixture();
    const d = setFilter(data, f({ groupIds: [ids.paper!], dueWithinDays: 2 }));
    expect(titles(d, T0)).toEqual(['p1']);
  });

  it('never shows closed tasks, and clears', () => {
    const { data, ids } = fixture();
    const done = completeTask(data, clock()(T0), ids.p1!);
    expect(titles(done, T0)).toEqual(['p2', 't1', 'u1']);
    const cleared = clearFilter(setFilter(done, f({ minProgress: 0.9 })));
    expect(isFilterActive(cleared.filter)).toBe(false);
  });

  it('normalizes stored filters', () => {
    const { data, ids } = fixture();
    const d = setFilter(data, f({ groupIds: [ids.paper!, ids.paper!, 'ghost'], minProgress: 3, dueWithinDays: -1 }));
    expect(d.filter).toEqual({ groupIds: [ids.paper], includeUngrouped: false, dueWithinDays: 0, minProgress: 1 });
  });
});

describe('remembered filter', () => {
  it('keeps an active filter through saving and loading, as between launches', () => {
    const ctx = clock();
    const g = ensureGroup(createEmptyData(), ctx(T0), 'Paper');
    const filtered = setFilter(g.data, {
      groupIds: [g.group.id],
      includeUngrouped: true,
      dueWithinDays: 7,
      minProgress: 0.5,
    });
    const reloaded = deserialize(serialize(filtered));
    expect(reloaded.filter).toEqual(filtered.filter);
    expect(isFilterActive(reloaded.filter)).toBe(true);
  });
});
