// The task card, opened by clicking a task: its details and the Done / Edit / Delete buttons.
import type { Store, Task } from '../core';
import {
  findSeries,
  findTask,
  flowMs,
  formatDueRelative,
  formatDuration,
  formatPercent,
  groupName,
  missedStats,
  parseTimeOfDay,
  progress,
} from '../core';
import { el, placeNear } from './dom';

export interface CardHandlers {
  onDone(taskId: string): void;
  onEdit(taskId: string): void;
  onDelete(taskId: string): void;
  /** Daily instances only. */
  onSkip(taskId: string): void;
  onEditSeries(seriesId: string): void;
  onStopRepeating(seriesId: string): void;
}

/** "9:00 PM" (or "21:00") in the user's locale, for a daily due time written "HH:MM". */
export function formatTimeOfDay(hhmm: string): string {
  const { hours, minutes } = parseTimeOfDay(hhmm);
  return new Date(2000, 0, 1, hours, minutes).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** "Tue, Dec 8, 9:00 PM" in the user's locale. */
export function formatDueDate(t: number): string {
  return new Date(t).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export class Card {
  private readonly node = el('div', { className: 'card' });
  private taskId: string | null = null;

  constructor(
    parent: HTMLElement,
    private readonly store: Store,
    private readonly handlers: CardHandlers,
  ) {
    this.node.hidden = true;
    parent.append(this.node);
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.node.contains(target);
  }

  open(taskId: string, x: number, y: number): void {
    this.taskId = taskId;
    const task = findTask(this.store.data, taskId);
    this.node.replaceChildren(
      el('strong', { textContent: task.title }),
      ...this.details(task, Date.now()).map((line) => el('div', { className: 'card-detail', textContent: line })),
      el('div', { className: 'card-actions' }, task.seriesId === null ? this.taskButtons() : this.dailyButtons(task.seriesId)),
    );
    this.node.hidden = false;
    placeNear(this.node, x, y);
  }

  close(): void {
    this.node.hidden = true;
    this.taskId = null;
  }

  private taskButtons(): HTMLElement[] {
    return [
      el('button', { textContent: 'Done', onclick: () => this.run(this.handlers.onDone) }),
      el('button', { textContent: 'Edit', onclick: () => this.run(this.handlers.onEdit) }),
      el('button', { textContent: 'Delete', className: 'danger', onclick: () => this.run(this.handlers.onDelete) }),
    ];
  }

  private dailyButtons(seriesId: string): HTMLElement[] {
    return [
      el('button', { textContent: 'Done', onclick: () => this.run(this.handlers.onDone) }),
      el('button', { textContent: 'Skip today', onclick: () => this.run(this.handlers.onSkip) }),
      el('button', { textContent: 'Edit series', onclick: () => this.run(() => this.handlers.onEditSeries(seriesId)) }),
      el('button', {
        textContent: 'Stop repeating',
        className: 'danger',
        onclick: () => this.run(() => this.handlers.onStopRepeating(seriesId)),
      }),
    ];
  }

  private details(task: Task, now: number): string[] {
    const data = this.store.data;
    const lines: string[] = [];
    const group = groupName(data, task.groupId);
    if (group) lines.push(group);
    if (task.seriesId !== null) {
      const series = findSeries(data, task.seriesId);
      lines.push(`Every day at ${formatTimeOfDay(series.rule.dueTime)}`);
      if (series.trackMissed) {
        const missed = missedStats(data, series.id, now);
        lines.push(`Missed ${missed.total} ${missed.total === 1 ? 'day' : 'days'} · ${missed.last30Days} in the last 30`);
      }
    }
    lines.push(`Due ${formatDueDate(task.dueAt)} · ${formatDueRelative(task.dueAt, now)}`);
    lines.push(`Flow time ${formatDuration(flowMs(task))} · ${formatPercent(progress(task, now))} down river`);
    return lines;
  }

  private run(action: (taskId: string) => void): void {
    const id = this.taskId;
    this.close();
    if (id !== null) action(id);
  }
}
