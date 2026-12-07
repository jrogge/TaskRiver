// Grass tiles and scenery, scattered over the ground around whatever river the drawing has.
// Placement comes from a fixed hash of the tile's position, so the scene looks the same every launch.
// Scenery is only placed where its whole sprite, plus a margin, is on grass, so it never covers a
// task (tests check this).
import { SCREEN_HEIGHT, SCREEN_WIDTH } from './geometry';
import { SURFACE, surfaceAt } from './scene';
import type { SceneField } from './scene';
import { SPRITE_SIZE } from './spriteData';
import type { Decoration } from './spriteData';

export const TILE = 16;

/** Clear grass kept around each piece of scenery, in pixels. */
const SCENERY_MARGIN = 3;

/** Out of 100 tiles, how many get each kind of scenery (if there's room for it). */
const SCENERY_ODDS: [Decoration, number][] = [
  ['tree', 20],
  ['rock', 10],
  ['flowers', 10],
  ['reeds', 6],
];

export interface PlacedDecoration {
  kind: Decoration;
  /** Centre of the sprite on the screen. */
  x: number;
  y: number;
}

/** A stable number in [0, 100) for a tile and a purpose. */
function tileHash(col: number, row: number, salt: number): number {
  let h = (col * 73856093) ^ (row * 19349663) ^ (salt * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) % 100;
}

function hasRoom(field: SceneField, x: number, y: number): boolean {
  const half = SPRITE_SIZE / 2 + SCENERY_MARGIN;
  for (let py = y - half; py < y + half; py++) {
    for (let px = x - half; px < x + half; px++) {
      if (surfaceAt(field, px, py) !== SURFACE.ground) return false;
    }
  }
  return true;
}

export function decorations(field: SceneField): PlacedDecoration[] {
  const out: PlacedDecoration[] = [];
  for (let row = 0; row * TILE < SCREEN_HEIGHT; row++) {
    for (let col = 0; col * TILE < SCREEN_WIDTH; col++) {
      let roll = tileHash(col, row, 1);
      const kind = SCENERY_ODDS.find(([, odds]) => (roll -= odds) < 0)?.[0];
      if (!kind) continue;
      // A small nudge off the tile's centre so the scenery doesn't sit on a grid.
      const x = col * TILE + TILE / 2 + (tileHash(col, row, 2) % 5) - 2;
      const y = row * TILE + TILE / 2 + (tileHash(col, row, 3) % 5) - 2;
      if (hasRoom(field, x, y)) out.push({ kind, x, y });
    }
  }
  return out;
}

/** Whether a tile is the lighter grass shade. */
export function isLightGrass(col: number, row: number): boolean {
  return tileHash(col, row, 4) < 30;
}
