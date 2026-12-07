// Where things sit on the 320×180 screen. Pure math, no DOM, so it can be tested directly.
import type { Task } from '../core';
import { progress } from '../core';

export const SCREEN_WIDTH = 320;
export const SCREEN_HEIGHT = 180;

/** How wide the river is drawn, in screen pixels; wide enough for 12 px objects in different lanes. */
export const RIVER_WIDTH = 22;

/** The overdue pool at the bottom-right, below the falls: an ellipse. */
export const POOL = { cx: 272, cy: 162, rx: 44, ry: 16 } as const;

/** The cliff the river drops over, just behind the waterfall. */
export const CLIFF = { left: 222, right: 250, top: 126, bottom: 153 } as const;

/** Control points the river's spline passes through, from source (first) to waterfall (last). */
const CONTROL_POINTS: Point[] = [
  { x: 4, y: 28 },
  { x: 56, y: 56 },
  { x: 92, y: 128 },
  { x: 146, y: 100 },
  { x: 190, y: 36 },
  { x: 236, y: 130 },
];

const SAMPLES_PER_SEGMENT = 40;

export interface Point {
  x: number;
  y: number;
}

export interface River {
  /** Points along the spline, evenly enough spaced for drawing and lookups. */
  points: Point[];
  /** Distance along the river to each point; cumulative[0] is 0. */
  cumulative: number[];
  length: number;
}

export interface RiverPoint extends Point {
  /** Unit vector pointing across the river (to the left of the flow). */
  nx: number;
  ny: number;
}

/** Catmull-Rom spline through the control points, sampled into a polyline. */
export function buildRiver(controls: Point[] = CONTROL_POINTS): River {
  const points: Point[] = [];
  const last = controls.length - 1;
  for (let i = 0; i < last; i++) {
    const p0 = controls[Math.max(0, i - 1)]!;
    const p1 = controls[i]!;
    const p2 = controls[i + 1]!;
    const p3 = controls[Math.min(last, i + 2)]!;
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s++) {
      points.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  points.push(controls[last]!);

  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumulative.push(cumulative[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { points, cumulative, length: cumulative[cumulative.length - 1]! };
}

function catmullRom(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a: number, b: number, c: number, d: number) =>
    0.5 *
    (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return { x: axis(p0.x, p1.x, p2.x, p3.x), y: axis(p0.y, p1.y, p2.y, p3.y) };
}

/** The point and sideways direction at a fraction of the river's length. 0 = source, 1 = waterfall. */
export function riverPointAt(river: River, fraction: number): RiverPoint {
  const f = Math.min(1, Math.max(0, fraction));
  const target = f * river.length;

  // Find the segment containing the target distance.
  let lo = 0;
  let hi = river.cumulative.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (river.cumulative[mid]! <= target) lo = mid;
    else hi = mid;
  }
  const a = river.points[lo]!;
  const b = river.points[hi]!;
  const segLength = river.cumulative[hi]! - river.cumulative[lo]!;
  const u = segLength > 0 ? (target - river.cumulative[lo]!) / segLength : 0;
  const x = a.x + (b.x - a.x) * u;
  const y = a.y + (b.y - a.y) * u;

  // Direction of flow, turned 90 degrees to get the sideways direction.
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x, y, nx: -dy / len, ny: dx / len };
}

/** Where a task is drawn while it's still in the river: its progress along the flow, its lane across. */
export function taskPosition(task: Task, now: number, river: River): Point {
  const along = riverPointAt(river, progress(task, now));
  const across = (task.lane - 0.5) * RIVER_WIDTH * 0.8;
  return { x: along.x + along.nx * across, y: along.y + along.ny * across };
}

/** Pool slots: three rows of six in the pool below the falls, where tasks wait once they are due. */
export function poolPosition(index: number): Point {
  const slot = index % 18;
  const column = slot % 6;
  const row = Math.floor(slot / 6);
  return { x: 252 + column * 10, y: 154 + row * 9 };
}

export function insidePool(x: number, y: number, margin = 0): boolean {
  return ((x - POOL.cx) / (POOL.rx + margin)) ** 2 + ((y - POOL.cy) / (POOL.ry + margin)) ** 2 <= 1;
}

/** Tasks that have reached the waterfall (or passed it) wait in the pool; the rest are in the river. */
export function splitTasks(tasks: Task[], now: number): { inRiver: Task[]; inPool: Task[] } {
  const inRiver: Task[] = [];
  const inPool: Task[] = [];
  for (const t of tasks) (now < t.dueAt ? inRiver : inPool).push(t);
  inPool.sort((a, b) => a.dueAt - b.dueAt || (a.id < b.id ? -1 : 1));
  return { inRiver, inPool };
}
