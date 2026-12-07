import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  RIVER_WIDTH,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  buildLayout,
  cutAtPool,
  insidePool,
  poolPosition,
  riverPointAt,
  roundCorners,
  splitTasks,
  taskPosition,
} from '../src/render/geometry';
import type { Task } from '../src/core';
import { DAY_MS } from '../src/core';
import { T0, at } from './helpers';

const shipped = buildLayout(readFileSync(new URL('../assets/river.svg', import.meta.url), 'utf8'));
const river = shipped.river;
const near = (a: number, b: number, eps = 0.01) => expect(Math.abs(a - b)).toBeLessThan(eps);

/** A 100×50 drawing: river along y = 10, then down into a pool at the bottom right. */
const simpleSvg = (pool = '<ellipse id="pool" cx="90" cy="40" rx="8" ry="6"/>', viewBox = '0 0 100 50') =>
  `<svg viewBox="${viewBox}"><path id="river" d="M 0 10 H 90 V 45"/>${pool}</svg>`;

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

describe('fitting the drawing to the screen', () => {
  it('scales the viewBox to fit, keeping its shape, and centres it', () => {
    // 100×50 scales by 3.2 to 320×160, leaving 10 px above and below.
    const layout = buildLayout(simpleSvg());
    const start = riverPointAt(layout.river, 0);
    near(start.x, 0);
    near(start.y, 10 + 10 * 3.2);
    near(layout.pool.cx, 90 * 3.2);
    near(layout.pool.cy, 10 + 40 * 3.2);
    near(layout.pool.rx, 8 * 3.2);
    near(layout.pool.ry, 6 * 3.2);
  });

  it('honours a viewBox that does not start at 0', () => {
    const a = buildLayout(simpleSvg());
    const b = buildLayout(
      `<svg viewBox="-5 7 100 50"><path id="river" d="M -5 17 H 85 V 52"/>` +
        `<ellipse id="pool" cx="85" cy="47" rx="8" ry="6"/></svg>`,
    );
    near(b.pool.cx, a.pool.cx);
    near(b.pool.cy, a.pool.cy);
    near(riverPointAt(b.river, 0).y, riverPointAt(a.river, 0).y);
  });

  it('starts a river drawn from beyond the edge where it comes onto the screen', () => {
    const layout = buildLayout(
      `<svg viewBox="0 0 320 180"><path id="river" d="M -50 90 H 200"/><circle id="pool" cx="200" cy="90" r="20"/></svg>`,
    );
    const start = riverPointAt(layout.river, 0);
    near(start.x, 0, 1e-6);
    near(start.y, 90, 1e-6);
    expect(() =>
      buildLayout(`<svg viewBox="0 0 320 180"><path id="river" d="M -50 -50 H -10"/><circle id="pool" cx="-10" cy="-50" r="5"/></svg>`),
    ).toThrow(/outside/);
  });

  it('keeps the shipped river on the screen', () => {
    for (const p of river.points) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(SCREEN_WIDTH);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(SCREEN_HEIGHT);
    }
  });
});

describe('rounding corners', () => {
  const corner = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it('replaces a sharp corner with a curve that starts and ends the given distance away', () => {
    const out = roundCorners(corner, [1], 20);
    expect(out[0]).toEqual({ x: 0, y: 0 });
    expect(out[1]).toEqual({ x: 80, y: 0 });
    expect(out[out.length - 2]).toEqual({ x: 100, y: 20 });
    expect(out).not.toContainEqual({ x: 100, y: 0 });
  });

  it('never takes more than half of a short side', () => {
    const out = roundCorners([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 100 }], [1], 20);
    expect(out[1]).toEqual({ x: 5, y: 0 });
  });

  it('leaves gentle bends and points that are not joints alone', () => {
    const gentle = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 200, y: 10 },
    ];
    expect(roundCorners(gentle, [1], 20)).toEqual(gentle);
    expect(roundCorners(corner, [], 20)).toEqual(corner);
  });
});

describe('ending the river at the pool', () => {
  const pool = { cx: 100, cy: 0, rx: 10, ry: 10 };

  it('cuts the river where it first reaches the pool edge', () => {
    const out = cutAtPool(
      [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 100, y: 0 },
        { x: 200, y: 0 },
      ],
      pool,
    );
    expect(out).toHaveLength(3);
    near(out[2]!.x, 90, 1e-6);
    near(out[2]!.y, 0, 1e-6);
  });

  it('puts the falls at the edge, pointing the way the river flows', () => {
    const layout = buildLayout(simpleSvg());
    expect(insidePool(layout.pool, layout.falls.at.x, layout.falls.at.y + 0.01)).toBe(true);
    near(layout.falls.dir.x, 0, 1e-9);
    near(layout.falls.dir.y, 1, 1e-9);
    near(riverPointAt(layout.river, 1).y, layout.falls.at.y, 1e-9);
  });

  it('refuses a river that starts in the pool or never reaches it', () => {
    expect(() => cutAtPool([{ x: 100, y: 0 }, { x: 300, y: 0 }], pool)).toThrow(/starts inside the pool/);
    expect(() => cutAtPool([{ x: 0, y: 50 }, { x: 300, y: 50 }], pool)).toThrow(/never reaches the pool/);
    expect(() => buildLayout(simpleSvg('<circle id="pool" cx="10" cy="45" r="3"/>'))).toThrow(/never reaches/);
  });
});

describe('pool slots', () => {
  it('gives a roomy pool many spots inside it, none in the falling water', () => {
    const layout = buildLayout(simpleSvg('<ellipse id="pool" cx="70" cy="40" rx="25" ry="9"/>'));
    expect(layout.slots.length).toBeGreaterThanOrEqual(10);
    const spots = new Set(layout.slots.map((p) => `${p.x},${p.y}`));
    expect(spots.size).toBe(layout.slots.length);
    for (const p of layout.slots) {
      expect(insidePool(layout.pool, p.x, p.y)).toBe(true);
      const dx = p.x - layout.falls.at.x;
      const dy = p.y - layout.falls.at.y;
      const inBand = dy >= 0 && dy <= 12 && Math.abs(dx) <= RIVER_WIDTH / 2 + 2;
      expect(inBand, `${p.x},${p.y}`).toBe(false);
    }
  });

  it('still has a spot in a tiny pool, and shares spots when tasks outnumber them', () => {
    const layout = buildLayout(simpleSvg('<circle id="pool" cx="90" cy="40" r="1"/>'));
    expect(layout.slots).toHaveLength(1);
    expect(poolPosition(layout, 5)).toEqual(layout.slots[0]);
  });

  it('fits several spots in the shipped pool', () => {
    expect(shipped.slots.length).toBeGreaterThanOrEqual(3);
  });
});

describe('river path', () => {
  it('has distances that never go down', () => {
    for (let i = 1; i < river.cumulative.length; i++) {
      expect(river.cumulative[i]!).toBeGreaterThanOrEqual(river.cumulative[i - 1]!);
    }
  });

  it('gives unit sideways vectors perpendicular to the flow', () => {
    for (let i = 0; i < river.points.length - 1; i += 7) {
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
  it('starts a new task at the source and moves it along with time', () => {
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
