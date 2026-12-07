// The changes the user makes by hand, each sent through the store as a core function.
import {
  DAY_MS,
  completeTask,
  createDailyTask,
  createTask,
  deleteTask,
  editSeries,
  editTask,
  findTask,
  reopenTask,
  resolveGroup,
  skipInstance,
  stopSeries,
} from '../core';
import type { Store } from '../core';
import type { UndoNote } from './undo';

export interface TaskFormValues {
  title: string;
  flowDays: number;
  groupName: string;
}

/** Completes a task and offers to undo it for a few seconds. */
export function completeAction(store: Store, note: UndoNote, taskId: string): void {
  const task = findTask(store.data, taskId);
  store.update((data, ctx) => completeTask(data, ctx, taskId));
  note.show(`Done: ${task.title}`, () => store.update((data) => reopenTask(data, taskId)));
}

export function deleteAction(store: Store, taskId: string): void {
  store.update((data) => deleteTask(data, taskId));
}

export function createAction(store: Store, values: TaskFormValues): void {
  store.update((data, ctx) => {
    const group = resolveGroup(data, ctx, values.groupName);
    return createTask(group.data, ctx, { title: values.title, flowDays: values.flowDays, groupId: group.groupId }).data;
  });
}

export interface TaskEditValues {
  title: string;
  groupName: string;
  /** The whole trip, if the user changed it. */
  flowDays?: number;
  /** The time left, if the user changed it. */
  leftDays?: number;
}

/**
 * Saves an edit. Only the times the user changed are changed: a new whole trip with the time left
 * untouched keeps the due time and moves the start. Daily instances have no times to edit here.
 */
export function editAction(store: Store, taskId: string, values: TaskEditValues): void {
  const isDaily = findTask(store.data, taskId).seriesId !== null;
  store.update((data, ctx) => {
    const group = resolveGroup(data, ctx, values.groupName);
    const task = findTask(group.data, taskId);
    const leftDays = values.leftDays ?? (values.flowDays !== undefined ? (task.dueAt - ctx.now) / DAY_MS : undefined);
    return editTask(group.data, ctx, taskId, {
      title: values.title,
      groupId: group.groupId,
      ...(isDaily ? {} : { flowDays: values.flowDays, leftDays }),
    });
  });
}

export interface DailyFormValues {
  title: string;
  groupName: string;
  /** Local time of day, "HH:MM". */
  dueTime: string;
  trackMissed: boolean;
}

/** "Repeat daily" in the form: makes the series and today's instance at once. */
export function createDailyAction(store: Store, values: DailyFormValues): void {
  store.update((data, ctx) => {
    const group = resolveGroup(data, ctx, values.groupName);
    return createDailyTask(group.data, ctx, {
      title: values.title,
      groupId: group.groupId,
      dueTime: values.dueTime,
      trackMissed: values.trackMissed,
    }).data;
  });
}

/** "Edit series": applies to today's instance and all later ones. */
export function editSeriesAction(store: Store, seriesId: string, values: DailyFormValues): void {
  store.update((data, ctx) => {
    const group = resolveGroup(data, ctx, values.groupName);
    return editSeries(group.data, ctx, seriesId, {
      title: values.title,
      groupId: group.groupId,
      dueTime: values.dueTime,
      trackMissed: values.trackMissed,
    });
  });
}

/** "Skip today": closes the instance without counting it as missed. */
export function skipAction(store: Store, taskId: string): void {
  store.update((data, ctx) => skipInstance(data, ctx, taskId));
}

/** "Stop repeating": no more instances, and today's leaves the river. */
export function stopRepeatingAction(store: Store, seriesId: string): void {
  store.update((data, ctx) => stopSeries(data, ctx, seriesId));
}
