import { describe, expect, it } from 'vitest';
import { buildRiver, poolPosition, riverPointAt, splitTasks, taskPosition, RIVER_WIDTH } from '../src/render/geometry';
import type { Task } from '../src/core';
import { DAY_MS } from '../src/core';
import { T0, at } from './helpers';

const river = buildRiver();
const near = (a: number, b: number, eps = 0.01) => expect(Math.abs(a - b)).toBeLessThan(eps);

function task(overrides: Partial<Task>): Task {
  return {
    id: 'x',
    title: 'x',
    groupId: null,
    seriesId: null,
    createdAt: T0,
    dueAt: T0 + DAY_MS,
    status: 'open',
    closedAt: null,
    notified: [],
    sprite: 'leaf',
    lane: 0.5,
    ...overrides,
  };
}

describe('river path', () => {
  it('starts at the source and ends at the waterfall', () => {
    const start = riverPointAt(river, 0);
    const end = riverPointAt(river, 1);
    near(start.x, 4);
    near(start.y, 28);
    near(end.x, 236);
    near(end.y, 130);
  });

  it('is longer than the straight line between its ends', () => {
    const straight = Math.hypot(236 - 4, 130 - 28);
    expect(river.length).toBeGreaterThan(straight);
  });

  it('has distances that never go down', () => {
    for (let i = 1; i < river.cumulative.length; i++) {
      expect(river.cumulative[i]!).toBeGreaterThanOrEqual(river.cumulative[i - 1]!);
    }
  });

  it('gives unit sideways vectors perpendicular to the flow', () => {
    // Check each polyline segment: its midpoint's normal must be unit length and perpendicular to the segment.
    for (let i = 0; i < river.points.length - 1; i += 17) {
      const mid = (river.cumulative[i]! + river.cumulative[i + 1]!) / 2;
      const p = riverPointAt(river, mid / river.length);
      near(Math.hypot(p.nx, p.ny), 1, 1e-9);
      const a = river.points[i]!;
      const b = river.points[i + 1]!;
      const dot = (b.x - a.x) * p.nx + (b.y - a.y) * p.ny;
      near(dot / Math.hypot(b.x - a.x, b.y - a.y), 0, 1e-6);
    }
  });

  it('clamps fractions outside 0 to 1', () => {
    expect(riverPointAt(river, -5).x).toBeCloseTo(riverPointAt(river, 0).x);
    expect(riverPointAt(river, 5).x).toBeCloseTo(riverPointAt(river, 1).x);
  });
});

describe('task positions in the river', () => {
  it('starts a new task at the source and a due task at the waterfall', () => {
    const fresh = taskPosition(task({ createdAt: T0, dueAt: T0 + DAY_MS }), T0, river);
    const source = riverPointAt(river, 0);
    near(fresh.x, source.x, 1e-6);
    near(fresh.y, source.y, 1e-6);

    const half = taskPosition(task({ createdAt: T0, dueAt: T0 + DAY_MS }), T0 + DAY_MS / 2, river);
    const mid = riverPointAt(river, 0.5);
    near(half.x, mid.x, 1e-6);
    near(half.y, mid.y, 1e-6);
  });

  it('puts lane 0.5 on the centre line and the other lanes on opposite banks', () => {
    const now = T0 + DAY_MS / 3;
    const base = { createdAt: T0, dueAt: T0 + DAY_MS };
    const centre = taskPosition(task({ ...base, lane: 0.5 }), now, river);
    const left = taskPosition(task({ ...base, lane: 0 }), now, river);
    const right = taskPosition(task({ ...base, lane: 1 }), now, river);
    near((left.x + right.x) / 2, centre.x, 1e-6);
    near((left.y + right.y) / 2, centre.y, 1e-6);
    const offset = Math.hypot(right.x - left.x, right.y - left.y);
    expect(offset).toBeCloseTo(RIVER_WIDTH * 0.8, 6);
  });
});

describe('splitTasks', () => {
  it('puts tasks before their due time in the river and the rest in the pool', () => {
    const now = at(5, 12);
    const early = task({ id: 'early', dueAt: at(6, 12) });
    const due = task({ id: 'due', dueAt: now });
    const late = task({ id: 'late', dueAt: at(4, 12) });
    const { inRiver, inPool } = splitTasks([early, due, late], now);
    expect(inRiver.map((t) => t.id)).toEqual(['early']);
    expect(inPool.map((t) => t.id)).toEqual(['late', 'due']);
  });
});

describe('pool slots', () => {
  it('gives every slot in the first rows its own spot', () => {
    const spots = new Set<string>();
    for (let i = 0; i < 18; i++) {
      const p = poolPosition(i);
      spots.add(`${p.x},${p.y}`);
    }
    expect(spots.size).toBe(18);
  });
});
