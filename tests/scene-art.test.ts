import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SPRITES } from '../src/core';
import { RIVER_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH, buildLayout, insidePool, riverPointAt, taskPosition } from '../src/render/geometry';
import type { SceneLayout } from '../src/render/geometry';
import { SURFACE, buildSceneField, surfaceAt } from '../src/render/scene';
import { DECORATION_SPRITES, SPRITE_LEGEND, SPRITE_SIZE, TASK_SPRITES } from '../src/render/spriteData';
import { decorations } from '../src/render/tileMap';
import type { Task } from '../src/core';

const layouts: [string, SceneLayout][] = [
  ['the shipped drawing', buildLayout(readFileSync(new URL('../assets/river.svg', import.meta.url), 'utf8'))],
  [
    'a winding curve',
    buildLayout(
      `<svg viewBox="0 0 320 180"><path id="river" d="M -10 30 C 80 -20 120 160 200 90 S 240 40 250 150"/>` +
        `<ellipse id="pool" cx="260" cy="160" rx="45" ry="16"/></svg>`,
    ),
  ],
];

const task = (lane: number, createdAt: number, dueAt: number): Task => ({
  id: 'x', title: 'x', groupId: null, seriesId: null, createdAt, dueAt, status: 'open',
  closedAt: null, notified: [], sprite: 'leaf', lane,
});

describe.each(layouts)('scene for %s', (_, layout) => {
  const field = buildSceneField(layout);

  it('puts every task in the river on water, at any progress and in any lane it can get', () => {
    for (const lane of [0.15, 0.5, 0.85]) {
      for (let f = 0; f <= 1; f += 0.02) {
        const p = taskPosition(task(lane, 0, 1000), f * 1000, layout.river);
        // A river can come in from the screen's edge, where a task is partly off screen at first.
        if (p.x < 0 || p.y < 0 || p.x >= SCREEN_WIDTH || p.y >= SCREEN_HEIGHT) continue;
        expect([SURFACE.river, SURFACE.pool], `lane ${lane}, progress ${f.toFixed(2)}`).toContain(
          surfaceAt(field, p.x, p.y),
        );
      }
    }
  });

  it('puts every pool slot inside the pool', () => {
    for (const p of layout.slots) expect(insidePool(layout.pool, p.x, p.y), `${p.x},${p.y}`).toBe(true);
  });

  it('lets the river flow over the pool rim where the falls are', () => {
    const { at, dir } = layout.falls;
    expect(surfaceAt(field, at.x - dir.x * 2, at.y - dir.y * 2)).toBe(SURFACE.river);
    expect(surfaceAt(field, at.x + dir.x * 2, at.y + dir.y * 2)).toBe(SURFACE.pool);
  });

  it('keeps every piece of scenery on grass, well away from the river and the pool', () => {
    const scenery = decorations(field);
    expect(scenery.length).toBeGreaterThan(5);
    for (const d of scenery) {
      // Check the sprite's whole 12×12 box, not just its centre.
      for (let y = d.y - 6; y < d.y + 6; y++) {
        for (let x = d.x - 6; x < d.x + 6; x++) {
          expect(surfaceAt(field, x, y), `${d.kind} at ${d.x},${d.y}`).toBe(SURFACE.ground);
        }
      }
      for (let i = 0; i <= 200; i++) {
        const p = riverPointAt(layout.river, i / 200);
        expect(Math.hypot(p.x - d.x, p.y - d.y), `${d.kind} at ${d.x},${d.y}`).toBeGreaterThan(RIVER_WIDTH / 2 + 6);
      }
    }
  });

  it('places the same scenery every time', () => {
    expect(decorations(buildSceneField(layout))).toEqual(decorations(field));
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
