// Shared helpers for creating and updating AppData immutably.
import { CoreError, DATA_VERSION, SPRITES } from './types';
import type { AppData, Ctx, Filter, Sprite, Task } from './types';

export const EMPTY_FILTER: Filter = {
  groupIds: [],
  includeUngrouped: false,
  dueWithinDays: null,
  minProgress: null,
};

export function createEmptyData(): AppData {
  return {
    version: DATA_VERSION,
    tasks: [],
    groups: [],
    series: [],
    filter: { ...EMPTY_FILTER, groupIds: [] },
    settings: { notifications: true, launchAtLogin: true },
  };
}

export function defaultCtx(): Ctx {
  return { now: Date.now(), newId: () => crypto.randomUUID(), random: Math.random };
}

export function cleanTitle(title: string): string {
  const t = title.replace(/\s+/g, ' ').trim();
  if (!t) throw new CoreError('Title cannot be empty');
  return t;
}

export function assertGroupExists(data: AppData, groupId: string | null): void {
  if (groupId !== null && !data.groups.some((g) => g.id === groupId)) {
    throw new CoreError(`No group with id ${groupId}`);
  }
}

export function pickSprite(ctx: Ctx): Sprite {
  return SPRITES[Math.floor(ctx.random() * SPRITES.length)] ?? 'leaf';
}

/** Lanes stay away from the banks so objects never overlap the shore. */
export function pickLane(ctx: Ctx): number {
  return 0.15 + ctx.random() * 0.7;
}

export function findTask(data: AppData, taskId: string): Task {
  const task = data.tasks.find((t) => t.id === taskId);
  if (!task) throw new CoreError(`No task with id ${taskId}`);
  return task;
}

export function updateTask(data: AppData, taskId: string, fn: (task: Task) => Task): AppData {
  findTask(data, taskId);
  return { ...data, tasks: data.tasks.map((t) => (t.id === taskId ? fn(t) : t)) };
}
