// Where things sit on the 320×180 screen. Pure math, no DOM, so it can be tested directly.
// The river's course and the pool come from the drawing in assets/river.svg (see svgRiver.ts).
import type { Task } from '../core';
import { progress } from '../core';
import { RiverSvgError, parseRiverSvg } from './svgRiver';
import type { Ellipse, Point, RiverDrawing } from './svgRiver';

export type { Ellipse, Point };

export const SCREEN_WIDTH = 320;
export const SCREEN_HEIGHT = 180;

/** How wide the river is drawn, in screen pixels; wide enough for 12 px objects in different lanes. */
export const RIVER_WIDTH = 22;

/** How far sharp corners in the drawing are rounded off, in screen pixels. */
const CORNER_ROUNDING = 20;
/** Turns gentler than this are left alone (curves sampled into short pieces turn a little at every point). */
const SHARP_TURN = (15 * Math.PI) / 180;
const CORNER_SAMPLES = 8;

/** How far the falls reach into the pool, in screen pixels. */
export const FALL_LENGTH = 9;

/** Pool slots: spacing between waiting tasks, and how far they keep from the pool's edge. */
const SLOT_SPACING = { x: 10, y: 9 };
const SLOT_INSET = 3;

export interface River {
  /** The centreline as a polyline, source first. */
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

/** Everything about where things are, worked out once from the drawing. */
export interface SceneLayout {
  river: River;
  /** The overdue pool, in screen pixels. */
  pool: Ellipse;
  /** Where the river pours into the pool, and the direction it pours in (a unit vector). */
  falls: { at: Point; dir: Point };
  /** Spots in the pool for overdue tasks, nearest the falls first. Never empty. */
  slots: Point[];
}

/** Reads assets/river.svg's text and lays the scene out on the 320×180 screen. */
export function buildLayout(svgText: string): SceneLayout {
  return layoutFromDrawing(parseRiverSvg(svgText));
}

export function layoutFromDrawing(drawing: RiverDrawing): SceneLayout {
  // Fit the drawing's viewBox to the screen, keeping its shape and centring it.
  const vb = drawing.viewBox;
  const scale = Math.min(SCREEN_WIDTH / vb.width, SCREEN_HEIGHT / vb.height);
  const ox = (SCREEN_WIDTH - vb.width * scale) / 2;
  const oy = (SCREEN_HEIGHT - vb.height * scale) / 2;
  const fit = (p: Point): Point => ({ x: ox + (p.x - vb.x) * scale, y: oy + (p.y - vb.y) * scale });
  const centre = fit({ x: drawing.pool.cx, y: drawing.pool.cy });
  const pool: Ellipse = { cx: centre.x, cy: centre.y, rx: drawing.pool.rx * scale, ry: drawing.pool.ry * scale };

  const rounded = roundCorners(drawing.points.map(fit), drawing.joints, CORNER_ROUNDING);
  const points = cutAtPool(startOnScreen(rounded), pool);
  const river = riverFromPolyline(points);

  const end = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const len = Math.hypot(end.x - before.x, end.y - before.y) || 1;
  const falls = { at: end, dir: { x: (end.x - before.x) / len, y: (end.y - before.y) / len } };

  return { river, pool, falls, slots: poolSlots(pool, falls) };
}

/** Replaces each sharp corner (at the given point indices) with a short curve. */
export function roundCorners(points: Point[], joints: number[], rounding: number): Point[] {
  const sharp = new Set(joints);
  const out: Point[] = [];
  points.forEach((p, i) => {
    const prev = points[i - 1];
    const next = points[i + 1];
    if (!sharp.has(i) || !prev || !next) {
      out.push(p);
      return;
    }
    const inLen = Math.hypot(p.x - prev.x, p.y - prev.y);
    const outLen = Math.hypot(next.x - p.x, next.y - p.y);
    if (inLen === 0 || outLen === 0) {
      out.push(p);
      return;
    }
    const a = { x: (p.x - prev.x) / inLen, y: (p.y - prev.y) / inLen };
    const b = { x: (next.x - p.x) / outLen, y: (next.y - p.y) / outLen };
    const turn = Math.acos(Math.min(1, Math.max(-1, a.x * b.x + a.y * b.y)));
    if (turn < SHARP_TURN) {
      out.push(p);
      return;
    }
    // Half of each neighbouring piece at most, so neighbouring corners never overlap.
    const r = Math.min(rounding, inLen / 2, outLen / 2);
    const from = { x: p.x - a.x * r, y: p.y - a.y * r };
    const to = { x: p.x + b.x * r, y: p.y + b.y * r };
    for (let s = 0; s <= CORNER_SAMPLES; s++) {
      const t = s / CORNER_SAMPLES;
      const u = 1 - t;
      out.push({
        x: u * u * from.x + 2 * u * t * p.x + t * t * to.x,
        y: u * u * from.y + 2 * u * t * p.y + t * t * to.y,
      });
    }
  });
  return out;
}

export function insidePool(pool: Ellipse, x: number, y: number, margin = 0): boolean {
  return ((x - pool.cx) / (pool.rx + margin)) ** 2 + ((y - pool.cy) / (pool.ry + margin)) ** 2 <= 1;
}

/** The river up to where it first reaches the pool's edge; that is where the falls are. */
export function cutAtPool(points: Point[], pool: Ellipse): Point[] {
  if (insidePool(pool, points[0]!.x, points[0]!.y)) {
    throw new RiverSvgError('the river starts inside the pool; draw it from the source to the pool');
  }
  // Work in the pool's own units, where it is a circle of radius 1 at the origin.
  const unit = (p: Point) => ({ x: (p.x - pool.cx) / pool.rx, y: (p.y - pool.cy) / pool.ry });
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const ua = unit(a);
    const ub = unit(b);
    const dx = ub.x - ua.x;
    const dy = ub.y - ua.y;
    // Solve |ua + t·(ub − ua)| = 1 for the first t in [0, 1].
    const qa = dx * dx + dy * dy;
    const qb = 2 * (ua.x * dx + ua.y * dy);
    const qc = ua.x * ua.x + ua.y * ua.y - 1;
    const disc = qb * qb - 4 * qa * qc;
    if (qa === 0 || disc < 0) continue;
    const t = (-qb - Math.sqrt(disc)) / (2 * qa);
    if (t < 0 || t > 1) continue;
    const kept = points.slice(0, i);
    if (t > 1e-9) kept.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    if (kept.length < 2) throw new RiverSvgError('the river is too short before it reaches the pool');
    return kept;
  }
  throw new RiverSvgError('the river never reaches the pool; its last end must be inside the pool');
}

function onScreen(p: Point): boolean {
  return p.x >= 0 && p.x <= SCREEN_WIDTH && p.y >= 0 && p.y <= SCREEN_HEIGHT;
}

/** Drops any part of the river before it first comes onto the screen, so new tasks are visible. */
export function startOnScreen(points: Point[]): Point[] {
  if (onScreen(points[0]!)) return points;
  const i = points.findIndex(onScreen);
  if (i < 0) throw new RiverSvgError('the river is entirely outside the drawing’s viewBox');
  const a = points[i - 1]!;
  const b = points[i]!;
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (onScreen({ x: a.x + (b.x - a.x) * mid, y: a.y + (b.y - a.y) * mid })) hi = mid;
    else lo = mid;
  }
  const edge = { x: a.x + (b.x - a.x) * hi, y: a.y + (b.y - a.y) * hi };
  return [edge, ...points.slice(i)];
}

export function riverFromPolyline(points: Point[]): River {
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    cumulative.push(cumulative[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return { points, cumulative, length: cumulative[cumulative.length - 1]! };
}

/** Whether a point is in the falling water: the band from the river's end into the pool. */
export function inFalls(falls: SceneLayout['falls'], x: number, y: number, margin = 0): boolean {
  const dx = x - falls.at.x;
  const dy = y - falls.at.y;
  const along = dx * falls.dir.x + dy * falls.dir.y;
  const across = -dx * falls.dir.y + dy * falls.dir.x;
  return along >= -margin && along <= FALL_LENGTH + margin && Math.abs(across) <= RIVER_WIDTH / 2 + margin;
}

/** A grid of spots inside the pool, clear of the falls where possible, nearest the falls first. */
export function poolSlots(pool: Ellipse, falls: SceneLayout['falls']): Point[] {
  const inner = { ...pool, rx: pool.rx - SLOT_INSET, ry: pool.ry - SLOT_INSET };
  const inside: Point[] = [];
  if (inner.rx > 0 && inner.ry > 0) {
    const cols = Math.floor(inner.rx / SLOT_SPACING.x);
    const rows = Math.floor(inner.ry / SLOT_SPACING.y);
    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        // Alternate rows are shifted by half a spot, so neighbours don't line up in columns.
        const x = Math.round(pool.cx + c * SLOT_SPACING.x + (r % 2 === 0 ? 0 : SLOT_SPACING.x / 2));
        const y = Math.round(pool.cy + r * SLOT_SPACING.y);
        if (insidePool(inner, x, y)) inside.push({ x, y });
      }
    }
  }
  const clear = inside.filter((p) => !inFalls(falls, p.x, p.y, 4));
  const slots = clear.length > 0 ? clear : inside;
  if (slots.length === 0) return [{ x: Math.round(pool.cx), y: Math.round(pool.cy) }];
  const landing = {
    x: falls.at.x + falls.dir.x * FALL_LENGTH,
    y: falls.at.y + falls.dir.y * FALL_LENGTH,
  };
  const dist = (p: Point) => Math.hypot(p.x - landing.x, p.y - landing.y);
  return slots.sort((a, b) => dist(a) - dist(b) || a.y - b.y || a.x - b.x);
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

/** Where the i-th overdue task waits in the pool. When there are more tasks than spots, they share. */
export function poolPosition(layout: SceneLayout, index: number): Point {
  return layout.slots[index % layout.slots.length]!;
}

/** Tasks that have reached the waterfall (or passed it) wait in the pool; the rest are in the river. */
export function splitTasks(tasks: Task[], now: number): { inRiver: Task[]; inPool: Task[] } {
  const inRiver: Task[] = [];
  const inPool: Task[] = [];
  for (const t of tasks) (now < t.dueAt ? inRiver : inPool).push(t);
  inPool.sort((a, b) => a.dueAt - b.dueAt || (a.id < b.id ? -1 : 1));
  return { inRiver, inPool };
}
