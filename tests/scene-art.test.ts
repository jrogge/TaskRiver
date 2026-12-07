import { describe, expect, it } from 'vitest';
import { SPRITES } from '../src/core';
import { CLIFF, POOL, RIVER_WIDTH, buildRiver, insidePool, poolPosition, riverPointAt, taskPosition } from '../src/render/geometry';
import { SURFACE, buildSceneField, surfaceAt } from '../src/render/scene';
import { DECORATION_SPRITES, SPRITE_LEGEND, SPRITE_SIZE, TASK_SPRITES } from '../src/render/spriteData';
import { TILE, TILE_MAP, decorations } from '../src/render/tileMap';
import type { Task } from '../src/core';

const river = buildRiver();
const field = buildSceneField(river);

const task = (lane: number, createdAt: number, dueAt: number): Task => ({
  id: 'x', title: 'x', groupId: null, seriesId: null, createdAt, dueAt, status: 'open',
  closedAt: null, notified: [], sprite: 'leaf', lane,
});

describe('scene', () => {
  it('puts every task in the river on water, at any progress and in any lane it can get', () => {
    for (const lane of [0.15, 0.5, 0.85]) {
      for (let f = 0; f <= 1; f += 0.05) {
        const p = taskPosition(task(lane, 0, 1000), f * 1000, river);
        expect(surfaceAt(field, p.x, p.y), `lane ${lane}, progress ${f.toFixed(2)}`).toBe(SURFACE.river);
      }
    }
  });

  it('puts every pool slot inside the pool', () => {
    for (let i = 0; i < 18; i++) {
      const p = poolPosition(i);
      expect(insidePool(p.x, p.y), `slot ${i}`).toBe(true);
    }
  });

  it('ends the river above the cliff, with the pool below it', () => {
    const end = riverPointAt(river, 1);
    expect(end.x).toBeGreaterThanOrEqual(CLIFF.left);
    expect(end.x).toBeLessThanOrEqual(CLIFF.right);
    expect(CLIFF.bottom).toBeGreaterThan(POOL.cy - POOL.ry - 2);
  });

  it('has ground far from the water', () => {
    expect(surfaceAt(field, 300, 10)).toBe(SURFACE.ground);
    expect(surfaceAt(field, 10, 170)).toBe(SURFACE.ground);
  });
});

describe('tile map', () => {
  it('is 20 tiles wide and covers the 180 px height', () => {
    expect(TILE_MAP.every((row) => row.length === 20)).toBe(true);
    expect(TILE_MAP.length * TILE).toBeGreaterThanOrEqual(180);
  });

  it('keeps every piece of scenery well away from the river, the pool and the cliff', () => {
    for (const d of decorations()) {
      const cx = d.col * TILE + TILE / 2;
      const cy = d.row * TILE + TILE / 2;
      // Check the sprite's whole 12×12 box, not just its centre.
      for (let y = cy - 6; y < cy + 6; y++) {
        for (let x = cx - 6; x < cx + 6; x++) {
          expect(surfaceAt(field, x, y), `${d.kind} at tile ${d.col},${d.row}`).toBe(SURFACE.ground);
        }
      }
      for (let i = 0; i <= 100; i++) {
        const p = riverPointAt(river, i / 100);
        expect(Math.hypot(p.x - cx, p.y - cy), `${d.kind} at tile ${d.col},${d.row}`).toBeGreaterThan(RIVER_WIDTH / 2 + 6);
      }
    }
  });
});

describe('sprites', () => {
  const all = { ...TASK_SPRITES, ...DECORATION_SPRITES };

  it('has one for every kind of task object', () => {
    for (const s of SPRITES) expect(TASK_SPRITES[s]).toBeDefined();
  });

  it('are all 12×12 and use only colors in the legend', () => {
    for (const [name, rows] of Object.entries(all)) {
      expect(rows, name).toHaveLength(SPRITE_SIZE);
      for (const row of rows) {
        expect(row, name).toHaveLength(SPRITE_SIZE);
        for (const ch of row) if (ch !== '.') expect(SPRITE_LEGEND[ch], `${name} uses "${ch}"`).toBeDefined();
      }
    }
  });
});
