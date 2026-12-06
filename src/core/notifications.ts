// Decides which notifications to send. Pure: the shell checks every minute, shows the returned
// messages with the OS notification API, then stores the returned data.
import type { AppData, NotificationKind, Task } from './types';
import { formatDueRelative } from './format';

/** "Nearing the falls" fires at this share of the way down river. */
export const SOON_THRESHOLD = 0.75;

export interface PendingNotification {
  taskId: string;
  kind: NotificationKind;
  /** When this notification became due to be sent. */
  triggerAt: number;
}

export interface OutgoingMessage {
  title: string;
  body: string;
  taskIds: string[];
}

function soonAt(task: Task): number {
  return task.createdAt + SOON_THRESHOLD * (task.dueAt - task.createdAt);
}

/** Notifications that should have fired by `now` and haven't. A due task never also gets "soon". */
export function pendingNotifications(data: AppData, now: number): PendingNotification[] {
  const out: PendingNotification[] = [];
  for (const t of data.tasks) {
    if (t.status !== 'open') continue;
    if (now >= t.dueAt) {
      if (!t.notified.includes('due')) out.push({ taskId: t.id, kind: 'due', triggerAt: t.dueAt });
    } else if (now >= soonAt(t) && !t.notified.includes('soon')) {
      out.push({ taskId: t.id, kind: 'soon', triggerAt: soonAt(t) });
    }
  }
  return out;
}

function markNotified(data: AppData, pending: PendingNotification[]): AppData {
  if (pending.length === 0) return data;
  const kinds = new Map<string, NotificationKind>(pending.map((p) => [p.taskId, p.kind]));
  return {
    ...data,
    tasks: data.tasks.map((t) => {
      const kind = kinds.get(t.id);
      if (!kind) return t;
      const add: NotificationKind[] = kind === 'due' ? ['soon', 'due'] : ['soon'];
      return { ...t, notified: [...new Set([...t.notified, ...add])] };
    }),
  };
}

function countPhrase(n: number, one: string, many: string): string {
  return n === 1 ? `1 task ${one}` : `${n} tasks ${many}`;
}

function catchUpMessage(items: PendingNotification[]): OutgoingMessage {
  const due = items.filter((p) => p.kind === 'due').length;
  const soon = items.length - due;
  const parts: string[] = [];
  if (due) parts.push(countPhrase(due, 'went over the falls', 'went over the falls'));
  if (soon) parts.push(due ? `${soon} ${soon === 1 ? 'is' : 'are'} nearing them` : countPhrase(soon, 'is nearing the falls', 'are nearing the falls'));
  return {
    title: 'While you were away',
    body: parts.join(' and '),
    taskIds: items.map((p) => p.taskId),
  };
}

/**
 * Returns the messages to show and the data with those tasks marked as notified.
 * Anything that became due before `launchedAt` (i.e. while the app was closed) is grouped into
 * one catch-up message. With notifications turned off, tasks are still marked, so turning them
 * back on doesn't send a flood of stale notifications.
 */
export function planNotifications(
  data: AppData,
  now: number,
  launchedAt: number,
): { messages: OutgoingMessage[]; data: AppData } {
  const pending = pendingNotifications(data, now);
  const updated = markNotified(data, pending);
  if (!data.settings.notifications || pending.length === 0) return { messages: [], data: updated };

  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  const missedWhileAway = pending.filter((p) => p.triggerAt < launchedAt);
  const live = pending.filter((p) => p.triggerAt >= launchedAt);

  const messages: OutgoingMessage[] = [];
  if (missedWhileAway.length) messages.push(catchUpMessage(missedWhileAway));
  for (const p of live) {
    const t = byId.get(p.taskId);
    if (!t) continue;
    messages.push(
      p.kind === 'due'
        ? { title: 'Over the falls', body: t.title, taskIds: [t.id] }
        : { title: 'Nearing the falls', body: `${t.title} (due ${formatDueRelative(t.dueAt, now)})`, taskIds: [t.id] },
    );
  }
  return { messages, data: updated };
}
