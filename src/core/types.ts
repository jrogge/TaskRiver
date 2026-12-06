// Core data types for Task River. All timestamps are milliseconds since the Unix epoch.

export type TaskStatus = 'open' | 'done' | 'missed' | 'skipped';

export type NotificationKind = 'soon' | 'due';

export const SPRITES = ['leaf', 'paperBoat', 'bottle', 'duck', 'lilyPad', 'log'] as const;
export type Sprite = (typeof SPRITES)[number];

export interface Task {
  id: string;
  title: string;
  groupId: string | null;
  /** Set when this task is one day's instance of a repeating series. */
  seriesId: string | null;
  /** Where this task's river starts. */
  createdAt: number;
  /** When it reaches the waterfall. */
  dueAt: number;
  status: TaskStatus;
  /** When the task became done, missed or skipped. */
  closedAt: number | null;
  /** Notifications already sent for this task. */
  notified: NotificationKind[];
  sprite: Sprite;
  /** Sideways position across the river, 0 to 1. */
  lane: number;
}

export interface Group {
  id: string;
  name: string;
  /** Index into the renderer's flag palette (0 to GROUP_COLOR_COUNT - 1). */
  color: number;
}

/** Tagged union so later rules (weekdays, everyNDays, weekly, monthly) can be added. */
export type RepeatRule = { kind: 'daily'; /** Local time of day, "HH:MM". */ dueTime: string };

export interface Series {
  id: string;
  title: string;
  groupId: string | null;
  sprite: Sprite;
  rule: RepeatRule;
  trackMissed: boolean;
  createdAt: number;
  /** Due time of the newest instance made; prevents making the same day twice. */
  lastSpawnedDueAt: number | null;
  stoppedAt: number | null;
}

export interface Filter {
  /** Show tasks in any of these groups. */
  groupIds: string[];
  /** Also show tasks with no group (only meaningful alongside the group condition). */
  includeUngrouped: boolean;
  /** Show tasks due within this many days (overdue tasks always match). */
  dueWithinDays: number | null;
  /** Show tasks at least this far down river, 0 to 1. */
  minProgress: number | null;
}

export interface Settings {
  notifications: boolean;
  launchAtLogin: boolean;
}

export const DATA_VERSION = 1;

export interface AppData {
  version: typeof DATA_VERSION;
  tasks: Task[];
  groups: Group[];
  series: Series[];
  filter: Filter;
  settings: Settings;
}

/** Everything a core operation needs from the outside world, injected so tests can fake it. */
export interface Ctx {
  now: number;
  newId: () => string;
  /** Returns a number in [0, 1). */
  random: () => number;
}

export class CoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CoreError';
  }
}
