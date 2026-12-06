import { CoreError } from './types';

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export interface TimeOfDay {
  hours: number;
  minutes: number;
}

/** Parses a local time of day written "HH:MM" (24-hour clock). */
export function parseTimeOfDay(text: string): TimeOfDay {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  if (!match) throw new CoreError(`Invalid time of day "${text}", expected HH:MM`);
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

/** The timestamp of `time` (local) on the day `dayOffset` days after the local day containing `ref`. */
export function atTimeOfDay(ref: number, dayOffset: number, time: TimeOfDay): number {
  const d = new Date(ref);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, time.hours, time.minutes).getTime();
}
