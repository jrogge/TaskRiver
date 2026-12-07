import { CoreError } from './types';
import type { AppData, Ctx, NotificationKind, Task } from './types';
import { DAY_MS } from './time';
import { assertGroupExists, cleanTitle, findTask, pickLane, pickSprite, updateTask } from './data';
import { progress } from './progress';
import { SOON_THRESHOLD } from './notifications';

export const MAX_FLOW_DAYS = 366;

function checkFlowDays(flowDays: number): void {
  if (!Number.isFinite(flowDays) || flowDays <= 0) throw new CoreError('Flow time must be more than 0 days');
  if (flowDays > MAX_FLOW_DAYS) throw new CoreError(`Flow time can be at most ${MAX_FLOW_DAYS} days`);
}

export interface NewTaskInput {
  title: string;
  flowDays: number;
  groupId?: string | null;
}

export function createTask(data: AppData, ctx: Ctx, input: NewTaskInput): { data: AppData; task: Task } {
  checkFlowDays(input.flowDays);
  const groupId = input.groupId ?? null;
  assertGroupExists(data, groupId);
  const task: Task = {
    id: ctx.newId(),
    title: cleanTitle(input.title),
    groupId,
    seriesId: null,
    createdAt: ctx.now,
    dueAt: ctx.now + Math.round(input.flowDays * DAY_MS),
    status: 'open',
    closedAt: null,
    notified: [],
    sprite: pickSprite(ctx),
    lane: pickLane(ctx),
  };
  return { data: { ...data, tasks: [...data.tasks, task] }, task };
}

export function completeTask(data: AppData, ctx: Ctx, taskId: string): AppData {
  const task = findTask(data, taskId);
  if (task.status !== 'open') throw new CoreError('Only open tasks can be completed');
  return updateTask(data, taskId, (t) => ({ ...t, status: 'done', closedAt: ctx.now }));
}

/** Undo for completion: puts a done task back in the river. */
export function reopenTask(data: AppData, taskId: string): AppData {
  const task = findTask(data, taskId);
  if (task.status !== 'done') throw new CoreError('Only completed tasks can be reopened');
  return updateTask(data, taskId, (t) => ({ ...t, status: 'open', closedAt: null }));
}

export interface TaskEdit {
  title?: string;
  groupId?: string | null;
  /** The whole trip from source to falls. Given alone, the task keeps its start and its due time moves. */
  flowDays?: number;
  /**
   * Time from now until the task reaches the falls; the due time becomes now + this, and the
   * start moves so the trip keeps its length (or takes flowDays, if that is given too). Negative
   * means already overdue. It can't be more than the whole trip.
   */
  leftDays?: number;
}

/**
 * Notifications whose moment is now in the future are forgotten, so a task whose
 * deadline was pushed back will notify again at the right time.
 */
function keepPastNotifications(task: Task, now: number): NotificationKind[] {
  return task.notified.filter((kind) =>
    kind === 'due' ? now >= task.dueAt : progress(task, now) >= SOON_THRESHOLD,
  );
}

export function editTask(data: AppData, ctx: Ctx, taskId: string, edit: TaskEdit): AppData {
  const task = findTask(data, taskId);
  if (edit.flowDays !== undefined || edit.leftDays !== undefined) {
    if (task.seriesId !== null) throw new CoreError('Daily tasks have a due time, not a flow time; edit the series');
  }
  if (edit.flowDays !== undefined) checkFlowDays(edit.flowDays);
  if (edit.leftDays !== undefined && !Number.isFinite(edit.leftDays)) throw new CoreError('Time left must be a number');

  const flow = edit.flowDays !== undefined ? Math.round(edit.flowDays * DAY_MS) : task.dueAt - task.createdAt;
  let createdAt = task.createdAt;
  let dueAt = task.dueAt;
  if (edit.leftDays !== undefined) {
    dueAt = ctx.now + Math.round(edit.leftDays * DAY_MS);
    createdAt = dueAt - flow;
    if (createdAt > ctx.now) throw new CoreError("Time left can't be more than the whole trip");
  } else if (edit.flowDays !== undefined) {
    dueAt = task.createdAt + flow;
  }
  if (edit.groupId !== undefined) assertGroupExists(data, edit.groupId);
  const title = edit.title !== undefined ? cleanTitle(edit.title) : task.title;

  return updateTask(data, taskId, (t) => {
    const next: Task = {
      ...t,
      title,
      groupId: edit.groupId !== undefined ? edit.groupId : t.groupId,
      createdAt,
      dueAt,
    };
    return { ...next, notified: keepPastNotifications(next, ctx.now) };
  });
}

export function deleteTask(data: AppData, taskId: string): AppData {
  findTask(data, taskId);
  return { ...data, tasks: data.tasks.filter((t) => t.id !== taskId) };
}
