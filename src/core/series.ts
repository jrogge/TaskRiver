// Daily repeating tasks.
//
// A series drops one instance into the river per occurrence. An instance's river starts 24 hours
// before its due time, so the next day's instance appears just as the current one reaches the
// falls. An overdue instance waits in the pool until the following occurrence comes due, then
// quietly becomes "missed". So a series has at most one object in the river and one in the pool.
import { CoreError } from './types';
import type { AppData, Ctx, RepeatRule, Series, Task } from './types';
import { DAY_MS, atTimeOfDay, parseTimeOfDay } from './time';
import { assertGroupExists, cleanTitle, findTask, pickLane, pickSprite, updateTask } from './data';

/** Safety cap on instances made in one pass (e.g. after the app was closed for a long time). */
const MAX_BACKFILL = 1000;

/** The first occurrence strictly after `t`. */
export function nextOccurrenceAfter(rule: RepeatRule, t: number): number {
  const time = parseTimeOfDay(rule.dueTime);
  const today = atTimeOfDay(t, 0, time);
  return today > t ? today : atTimeOfDay(t, 1, time);
}

/** The last occurrence at or before `t`. */
export function lastOccurrenceAtOrBefore(rule: RepeatRule, t: number): number {
  const time = parseTimeOfDay(rule.dueTime);
  const today = atTimeOfDay(t, 0, time);
  return today <= t ? today : atTimeOfDay(t, -1, time);
}

/** The newest occurrence whose river has started (due time minus 24 hours is not in the future). */
function newestStartedOccurrence(rule: RepeatRule, now: number): number {
  const upcoming = nextOccurrenceAfter(rule, now);
  return upcoming - DAY_MS <= now ? upcoming : lastOccurrenceAtOrBefore(rule, now);
}

function makeInstance(series: Series, ctx: Ctx, dueAt: number): Task {
  return {
    id: ctx.newId(),
    title: series.title,
    groupId: series.groupId,
    seriesId: series.id,
    createdAt: dueAt - DAY_MS,
    dueAt,
    status: 'open',
    closedAt: null,
    notified: [],
    sprite: series.sprite,
    lane: pickLane(ctx),
  };
}

export function findSeries(data: AppData, seriesId: string): Series {
  const s = data.series.find((x) => x.id === seriesId);
  if (!s) throw new CoreError(`No series with id ${seriesId}`);
  return s;
}

function replaceSeries(data: AppData, series: Series): AppData {
  return { ...data, series: data.series.map((s) => (s.id === series.id ? series : s)) };
}

/**
 * Makes every instance that has started since the series last spawned. On a series' first run only
 * the current occurrence is made. Occurrences that passed while the app was closed are made too, so
 * they can be counted as missed; `settleMissed` closes them right away.
 */
export function spawnInstances(data: AppData, ctx: Ctx): AppData {
  let tasks = data.tasks;
  let changed = false;
  const series = data.series.map((s) => {
    if (s.stoppedAt !== null) return s;
    const target = newestStartedOccurrence(s.rule, ctx.now);
    if (s.lastSpawnedDueAt !== null && target <= s.lastSpawnedDueAt) return s;

    const dueTimes: number[] = [];
    if (s.lastSpawnedDueAt === null) {
      dueTimes.push(target);
    } else {
      let d = nextOccurrenceAfter(s.rule, s.lastSpawnedDueAt);
      while (d <= target && dueTimes.length < MAX_BACKFILL) {
        dueTimes.push(d);
        d = nextOccurrenceAfter(s.rule, d);
      }
      // After a very long absence, skip straight to the current occurrence.
      if (dueTimes.at(-1) !== target) dueTimes.push(target);
    }
    tasks = [...tasks, ...dueTimes.map((d) => makeInstance(s, ctx, d))];
    changed = true;
    return { ...s, lastSpawnedDueAt: target };
  });
  return changed ? { ...data, tasks, series } : data;
}

/** Open instances become missed once the following occurrence has come due. */
export function settleMissed(data: AppData, ctx: Ctx): AppData {
  const bySeries = new Map(data.series.map((s) => [s.id, s]));
  let changed = false;
  const tasks = data.tasks.map((t) => {
    if (t.status !== 'open' || t.seriesId === null) return t;
    const s = bySeries.get(t.seriesId);
    if (!s) return t;
    const replacedAt = nextOccurrenceAfter(s.rule, t.dueAt);
    if (replacedAt > ctx.now) return t;
    changed = true;
    return { ...t, status: 'missed' as const, closedAt: replacedAt };
  });
  return changed ? { ...data, tasks } : data;
}

/** Run at launch and every minute: brings daily tasks up to date. */
export function tickSeries(data: AppData, ctx: Ctx): AppData {
  return settleMissed(spawnInstances(data, ctx), ctx);
}

export interface NewDailyTaskInput {
  title: string;
  dueTime: string;
  groupId?: string | null;
  trackMissed?: boolean;
}

/** Creates a daily series and its current instance. */
export function createDailyTask(data: AppData, ctx: Ctx, input: NewDailyTaskInput): { data: AppData; series: Series } {
  parseTimeOfDay(input.dueTime);
  const groupId = input.groupId ?? null;
  assertGroupExists(data, groupId);
  const series: Series = {
    id: ctx.newId(),
    title: cleanTitle(input.title),
    groupId,
    sprite: pickSprite(ctx),
    rule: { kind: 'daily', dueTime: input.dueTime },
    trackMissed: input.trackMissed ?? false,
    createdAt: ctx.now,
    lastSpawnedDueAt: null,
    stoppedAt: null,
  };
  const withSeries = { ...data, series: [...data.series, series] };
  const spawned = spawnInstances(withSeries, ctx);
  return { data: spawned, series: findSeries(spawned, series.id) };
}

export interface SeriesEdit {
  title?: string;
  groupId?: string | null;
  dueTime?: string;
  trackMissed?: boolean;
}

/** Edits a series. Title and group also change on its open instances; a new due time moves the current one. */
export function editSeries(data: AppData, ctx: Ctx, seriesId: string, edit: SeriesEdit): AppData {
  const s = findSeries(data, seriesId);
  if (edit.dueTime !== undefined) parseTimeOfDay(edit.dueTime);
  if (edit.groupId !== undefined) assertGroupExists(data, edit.groupId);

  const rule: RepeatRule = edit.dueTime !== undefined ? { kind: 'daily', dueTime: edit.dueTime } : s.rule;
  const timeChanged = rule.dueTime !== s.rule.dueTime;
  const newDue = timeChanged ? nextOccurrenceAfter(rule, ctx.now) : null;

  const updated: Series = {
    ...s,
    title: edit.title !== undefined ? cleanTitle(edit.title) : s.title,
    groupId: edit.groupId !== undefined ? edit.groupId : s.groupId,
    trackMissed: edit.trackMissed ?? s.trackMissed,
    rule,
    lastSpawnedDueAt: newDue ?? s.lastSpawnedDueAt,
  };

  const tasks = data.tasks.map((t) => {
    if (t.seriesId !== seriesId || t.status !== 'open') return t;
    const base = { ...t, title: updated.title, groupId: updated.groupId };
    // Only the instance still in the river moves; one already in the pool stays where it is.
    if (newDue !== null && t.dueAt > ctx.now) {
      return { ...base, dueAt: newDue, createdAt: newDue - DAY_MS, notified: [] };
    }
    return base;
  });
  return { ...replaceSeries(data, updated), tasks };
}

/** "Skip today": closes the instance without counting it as missed. */
export function skipInstance(data: AppData, ctx: Ctx, taskId: string): AppData {
  const t = findTask(data, taskId);
  if (t.seriesId === null) throw new CoreError('Only daily tasks can be skipped');
  if (t.status !== 'open') throw new CoreError('Only open tasks can be skipped');
  return updateTask(data, taskId, (x) => ({ ...x, status: 'skipped', closedAt: ctx.now }));
}

/** "Stop repeating": no more instances, and open ones leave the river. Past history is kept. */
export function stopSeries(data: AppData, ctx: Ctx, seriesId: string): AppData {
  const s = findSeries(data, seriesId);
  if (s.stoppedAt !== null) return data;
  return {
    ...replaceSeries(data, { ...s, stoppedAt: ctx.now }),
    tasks: data.tasks.filter((t) => !(t.seriesId === seriesId && t.status === 'open')),
  };
}

export interface MissedStats {
  total: number;
  last30Days: number;
}

export function missedStats(data: AppData, seriesId: string, now: number): MissedStats {
  findSeries(data, seriesId);
  const missed = data.tasks.filter((t) => t.seriesId === seriesId && t.status === 'missed');
  return {
    total: missed.length,
    last30Days: missed.filter((t) => t.dueAt > now - 30 * DAY_MS && t.dueAt <= now).length,
  };
}
