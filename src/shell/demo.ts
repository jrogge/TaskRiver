// Development only: a few tasks at different points along the river, so the placeholder art has
// something to show before the task form exists (milestone 3). Never used in the desktop build.
import type { AppData, Ctx, Task } from '../core';
import { DAY_MS, ensureGroup, pickLane, pickSprite } from '../core';

interface DemoTask {
  title: string;
  group: string | null;
  /** How long ago the task started, in days. */
  startedDaysAgo: number;
  /** Total flow time, in days. */
  flowDays: number;
}

const DEMO: DemoTask[] = [
  { title: 'Water plants', group: 'Home', startedDaysAgo: 0.5, flowDays: 2 },
  { title: 'Reply to email', group: 'Work', startedDaysAgo: 1.2, flowDays: 2 },
  { title: 'Book dentist', group: 'Home', startedDaysAgo: 3, flowDays: 5 },
  { title: 'Draft report', group: 'Work', startedDaysAgo: 4.5, flowDays: 5 },
  { title: 'Pay rent', group: null, startedDaysAgo: 0.1, flowDays: 1 },
  { title: 'Overdue thing', group: 'Work', startedDaysAgo: 3, flowDays: 1 },
];

export function seedDemoTasks(data: AppData, ctx: Ctx): AppData {
  let next = data;
  const groupIds = new Map<string, string>();
  for (const name of ['Home', 'Work']) {
    const result = ensureGroup(next, ctx, name);
    next = result.data;
    groupIds.set(name, result.group.id);
  }

  const tasks: Task[] = DEMO.map((d) => {
    const createdAt = ctx.now - d.startedDaysAgo * DAY_MS;
    return {
      id: ctx.newId(),
      title: d.title,
      groupId: d.group === null ? null : (groupIds.get(d.group) ?? null),
      seriesId: null,
      createdAt,
      dueAt: createdAt + d.flowDays * DAY_MS,
      status: 'open',
      closedAt: null,
      notified: [],
      sprite: pickSprite(ctx),
      lane: pickLane(ctx),
    };
  });
  return { ...next, tasks: [...next.tasks, ...tasks] };
}
