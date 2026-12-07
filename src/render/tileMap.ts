// The one hand-authored map: 20 × 12 tiles of 16 × 16 pixels (the last row is half off screen).
// '.' and ',' are two shades of grass; letters place scenery, kept away from the water so it never
// covers a task (tests check this).
import type { Decoration } from './spriteData';

export const TILE = 16;

export const TILE_MAP = [
  '.,.T....o...,..T.,..',
  '..,..,..f.....,..o.,',
  '.,..,.T...,..,..,T..',
  ',.......,...,...,..o',
  '.T.....,.....,..T...',
  '..r...o...,....r.f..',
  '.,...,..,..o......T.',
  '..T......,.f......,.',
  '.f...,...T.....,..o.',
  ',..o...,..r.,.......',
  '..T...f....T.,......',
  '.,..o.......,.......',
];

const DECORATION_CODES: Record<string, Decoration> = { T: 'tree', o: 'rock', r: 'reeds', f: 'flowers' };

export interface PlacedDecoration {
  kind: Decoration;
  /** Tile column and row. */
  col: number;
  row: number;
}

export function decorations(): PlacedDecoration[] {
  const out: PlacedDecoration[] = [];
  TILE_MAP.forEach((line, row) => {
    [...line].forEach((ch, col) => {
      const kind = DECORATION_CODES[ch];
      if (kind) out.push({ kind, col, row });
    });
  });
  return out;
}

/** Whether a tile is the lighter grass shade. Scenery tiles sit on the darker one. */
export function isLightGrass(col: number, row: number): boolean {
  return TILE_MAP[row]?.[col] === ',';
}
