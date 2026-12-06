// Short human-readable strings for tooltips, the task card and notifications.
import { DAY_MS, HOUR_MS, MINUTE_MS } from './time';

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** A duration as days, hours or minutes, whichever is largest. Rounded, at least 1 minute. */
export function formatDuration(ms: number): string {
  const abs = Math.abs(ms);
  if (abs >= DAY_MS) return plural(Math.round((abs / DAY_MS) * 10) / 10, 'day');
  if (abs >= HOUR_MS) return plural(Math.round(abs / HOUR_MS), 'hour');
  return plural(Math.max(1, Math.round(abs / MINUTE_MS)), 'minute');
}

/** "in 2 days", "in 3 hours", "now", "5 hours late". */
export function formatDueRelative(dueAt: number, now: number): string {
  const diff = dueAt - now;
  if (Math.abs(diff) < MINUTE_MS) return 'now';
  return diff > 0 ? `in ${formatDuration(diff)}` : `${formatDuration(diff)} late`;
}

export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
