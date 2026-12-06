// The changes the user makes by hand, each sent through the store as a core function.
import { completeTask, createTask, deleteTask, editTask, findTask, reopenTask, resolveGroup } from '../core';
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

/** Saves an edit. Daily instances have a due time rather than a flow time, so theirs is left alone. */
export function editAction(store: Store, taskId: string, values: TaskFormValues): void {
  const isDaily = findTask(store.data, taskId).seriesId !== null;
  store.update((data, ctx) => {
    const group = resolveGroup(data, ctx, values.groupName);
    return editTask(group.data, ctx, taskId, {
      title: values.title,
      groupId: group.groupId,
      ...(isDaily ? {} : { flowDays: values.flowDays }),
    });
  });
}
