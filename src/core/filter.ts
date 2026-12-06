import type { AppData, Filter, Task } from './types';
import { DAY_MS } from './time';
import { EMPTY_FILTER } from './data';
import { progress } from './progress';

export function hasGroupCondition(filter: Filter): boolean {
  return filter.groupIds.length > 0 || filter.includeUngrouped;
}

export function isFilterActive(filter: Filter): boolean {
  return hasGroupCondition(filter) || filter.dueWithinDays !== null || filter.minProgress !== null;
}

/**
 * Conditions of different kinds combine with AND; groups within the group condition combine with OR.
 * Status is not considered here; see visibleTasks.
 */
export function matchesFilter(task: Task, filter: Filter, now: number): boolean {
  if (hasGroupCondition(filter)) {
    const inGroup = task.groupId === null ? filter.includeUngrouped : filter.groupIds.includes(task.groupId);
    if (!inGroup) return false;
  }
  if (filter.dueWithinDays !== null && task.dueAt - now > filter.dueWithinDays * DAY_MS) return false;
  if (filter.minProgress !== null && progress(task, now) < filter.minProgress) return false;
  return true;
}

/** The tasks to draw: open (in the river or the pool) and matching the current filter. */
export function visibleTasks(data: AppData, now: number): Task[] {
  return data.tasks.filter((t) => t.status === 'open' && matchesFilter(t, data.filter, now));
}

/** Stores a filter, dropping unknown groups and clamping numbers to sensible ranges. */
export function setFilter(data: AppData, filter: Filter): AppData {
  const known = new Set(data.groups.map((g) => g.id));
  const num = (v: number | null, lo: number, hi: number) =>
    v === null || !Number.isFinite(v) ? null : Math.min(hi, Math.max(lo, v));
  return {
    ...data,
    filter: {
      groupIds: [...new Set(filter.groupIds)].filter((id) => known.has(id)),
      includeUngrouped: filter.includeUngrouped,
      dueWithinDays: num(filter.dueWithinDays, 0, 10_000),
      minProgress: num(filter.minProgress, 0, 1),
    },
  };
}

export function clearFilter(data: AppData): AppData {
  return { ...data, filter: { ...EMPTY_FILTER, groupIds: [] } };
}
