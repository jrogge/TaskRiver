import { CoreError } from './types';
import type { AppData, Ctx, Group } from './types';
import { cleanTitle } from './data';

export const GROUP_COLOR_COUNT = 8;

function cleanName(name: string): string {
  try {
    return cleanTitle(name);
  } catch {
    throw new CoreError('Group name cannot be empty');
  }
}

/** First palette color not used by any group, or wrap around when all are taken. */
function nextColor(groups: Group[]): number {
  const used = new Set(groups.map((g) => g.color));
  for (let c = 0; c < GROUP_COLOR_COUNT; c++) if (!used.has(c)) return c;
  return groups.length % GROUP_COLOR_COUNT;
}

export function findGroupByName(data: AppData, name: string): Group | undefined {
  const key = cleanName(name).toLowerCase();
  return data.groups.find((g) => g.name.toLowerCase() === key);
}

/**
 * Returns the group with this name (case-insensitive), creating it if needed.
 * This is how the task form creates groups: the user types a name.
 */
export function ensureGroup(data: AppData, ctx: Ctx, name: string): { data: AppData; group: Group } {
  const existing = findGroupByName(data, name);
  if (existing) return { data, group: existing };
  const group: Group = { id: ctx.newId(), name: cleanName(name), color: nextColor(data.groups) };
  return { data: { ...data, groups: [...data.groups, group] }, group };
}

export function renameGroup(data: AppData, groupId: string, name: string): AppData {
  const clean = cleanName(name);
  if (!data.groups.some((g) => g.id === groupId)) throw new CoreError(`No group with id ${groupId}`);
  const clash = data.groups.find((g) => g.id !== groupId && g.name.toLowerCase() === clean.toLowerCase());
  if (clash) throw new CoreError(`A group named "${clash.name}" already exists`);
  return { ...data, groups: data.groups.map((g) => (g.id === groupId ? { ...g, name: clean } : g)) };
}

/** Deletes a group. Its tasks and series stay, ungrouped; the filter forgets it. */
export function deleteGroup(data: AppData, groupId: string): AppData {
  if (!data.groups.some((g) => g.id === groupId)) throw new CoreError(`No group with id ${groupId}`);
  return {
    ...data,
    groups: data.groups.filter((g) => g.id !== groupId),
    tasks: data.tasks.map((t) => (t.groupId === groupId ? { ...t, groupId: null } : t)),
    series: data.series.map((s) => (s.groupId === groupId ? { ...s, groupId: null } : s)),
    filter: { ...data.filter, groupIds: data.filter.groupIds.filter((id) => id !== groupId) },
  };
}

/**
 * Turns a group name typed into a form into a group id. A blank name means no group; an unknown name
 * creates the group. Returns the (possibly updated) data along with the id.
 */
export function resolveGroup(data: AppData, ctx: Ctx, name: string | null): { data: AppData; groupId: string | null } {
  if (name === null || name.trim() === '') return { data, groupId: null };
  const result = ensureGroup(data, ctx, name);
  return { data: result.data, groupId: result.group.id };
}

/** The name of a group by id, or null when there is no group. */
export function groupName(data: AppData, groupId: string | null): string | null {
  if (groupId === null) return null;
  return data.groups.find((g) => g.id === groupId)?.name ?? null;
}
