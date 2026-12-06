import type { Task } from './types';
import { DAY_MS } from './time';

/** Share of the task's flow time that has passed, clamped to [0, 1]. 1 = at or over the waterfall. */
export function progress(task: Pick<Task, 'createdAt' | 'dueAt'>, now: number): number {
  const span = task.dueAt - task.createdAt;
  if (span <= 0) return 1;
  return Math.min(1, Math.max(0, (now - task.createdAt) / span));
}

export function flowMs(task: Pick<Task, 'createdAt' | 'dueAt'>): number {
  return task.dueAt - task.createdAt;
}

export function flowDays(task: Pick<Task, 'createdAt' | 'dueAt'>): number {
  return flowMs(task) / DAY_MS;
}

/** Negative once the task is overdue. */
export function timeRemaining(task: Pick<Task, 'dueAt'>, now: number): number {
  return task.dueAt - now;
}

export function isOverdue(task: Pick<Task, 'dueAt'>, now: number): boolean {
  return now >= task.dueAt;
}
