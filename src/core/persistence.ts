// Turning AppData into the JSON file and back. File access itself lives in the shell (Tauri);
// it only has to implement TextStorage, writing atomically (temp file, then rename).
import { CoreError, DATA_VERSION, SPRITES } from './types';
import type { AppData, Filter, Group, Series, Settings, Task } from './types';
import { createEmptyData } from './data';

export interface TextStorage {
  /** Returns null when no file exists yet. */
  read(): Promise<string | null>;
  /** Must replace the file atomically. */
  write(text: string): Promise<void>;
}

export function serialize(data: AppData): string {
  return JSON.stringify(data, null, 2);
}

type Json = Record<string, unknown>;

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function str(o: Json, k: string): string {
  const v = o[k];
  if (typeof v !== 'string') throw new CoreError(`Expected "${k}" to be a string`);
  return v;
}
function num(o: Json, k: string): number {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new CoreError(`Expected "${k}" to be a number`);
  return v;
}
function strOrNull(o: Json, k: string): string | null {
  return o[k] === null || o[k] === undefined ? null : str(o, k);
}
function numOrNull(o: Json, k: string): number | null {
  return o[k] === null || o[k] === undefined ? null : num(o, k);
}
function arr(o: Json, k: string): unknown[] {
  const v = o[k] ?? [];
  if (!Array.isArray(v)) throw new CoreError(`Expected "${k}" to be a list`);
  return v;
}
function obj(v: unknown, what: string): Json {
  if (!isObj(v)) throw new CoreError(`Expected ${what} to be an object`);
  return v;
}

function parseTask(v: unknown): Task {
  const o = obj(v, 'a task');
  const status = str(o, 'status');
  if (!['open', 'done', 'missed', 'skipped'].includes(status)) throw new CoreError(`Unknown task status "${status}"`);
  const sprite = str(o, 'sprite');
  return {
    id: str(o, 'id'),
    title: str(o, 'title'),
    groupId: strOrNull(o, 'groupId'),
    seriesId: strOrNull(o, 'seriesId'),
    createdAt: num(o, 'createdAt'),
    dueAt: num(o, 'dueAt'),
    status: status as Task['status'],
    closedAt: numOrNull(o, 'closedAt'),
    notified: arr(o, 'notified').filter((k): k is 'soon' | 'due' => k === 'soon' || k === 'due'),
    sprite: (SPRITES as readonly string[]).includes(sprite) ? (sprite as Task['sprite']) : 'leaf',
    lane: Math.min(1, Math.max(0, num(o, 'lane'))),
  };
}

function parseGroup(v: unknown): Group {
  const o = obj(v, 'a group');
  return { id: str(o, 'id'), name: str(o, 'name'), color: num(o, 'color') };
}

function parseSeries(v: unknown): Series {
  const o = obj(v, 'a series');
  const rule = obj(o.rule, 'a repeat rule');
  if (rule.kind !== 'daily') throw new CoreError(`Unknown repeat rule "${String(rule.kind)}"`);
  const sprite = str(o, 'sprite');
  return {
    id: str(o, 'id'),
    title: str(o, 'title'),
    groupId: strOrNull(o, 'groupId'),
    sprite: (SPRITES as readonly string[]).includes(sprite) ? (sprite as Series['sprite']) : 'leaf',
    rule: { kind: 'daily', dueTime: str(rule, 'dueTime') },
    trackMissed: o.trackMissed === true,
    createdAt: num(o, 'createdAt'),
    lastSpawnedDueAt: numOrNull(o, 'lastSpawnedDueAt'),
    stoppedAt: numOrNull(o, 'stoppedAt'),
  };
}

function parseFilter(v: unknown): Filter {
  if (!isObj(v)) return createEmptyData().filter;
  return {
    groupIds: arr(v, 'groupIds').filter((x): x is string => typeof x === 'string'),
    includeUngrouped: v.includeUngrouped === true,
    dueWithinDays: numOrNull(v, 'dueWithinDays'),
    minProgress: numOrNull(v, 'minProgress'),
  };
}

function parseSettings(v: unknown): Settings {
  const d = createEmptyData().settings;
  if (!isObj(v)) return d;
  return {
    notifications: typeof v.notifications === 'boolean' ? v.notifications : d.notifications,
    launchAtLogin: typeof v.launchAtLogin === 'boolean' ? v.launchAtLogin : d.launchAtLogin,
  };
}

/**
 * Upgrades older file versions to the current shape. Version 1 is the first, so there is nothing
 * to do yet; add a step here for each future version.
 */
function migrate(raw: Json): Json {
  const version = raw.version;
  if (typeof version !== 'number') throw new CoreError('Data file has no version');
  if (version > DATA_VERSION) throw new CoreError(`Data file is from a newer version (${version}) of Task River`);
  return raw;
}

/** Parses the data file. Throws CoreError if it is not a Task River file or is damaged. */
export function deserialize(text: string): AppData {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new CoreError('Data file is not valid JSON');
  }
  const o = migrate(obj(raw, 'the data file'));
  return {
    version: DATA_VERSION,
    tasks: arr(o, 'tasks').map(parseTask),
    groups: arr(o, 'groups').map(parseGroup),
    series: arr(o, 'series').map(parseSeries),
    filter: parseFilter(o.filter),
    settings: parseSettings(o.settings),
  };
}

/** In-memory storage for tests and for running the UI in a plain browser during development. */
export class MemoryStorage implements TextStorage {
  constructor(public text: string | null = null) {}
  async read() {
    return this.text;
  }
  async write(text: string) {
    this.text = text;
  }
}
