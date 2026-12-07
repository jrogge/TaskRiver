// Paints the still scene once: grass tiles, banks, river, cliff, pool and scenery.
import { CLIFF, RIVER_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH } from './geometry';
import { PALETTE } from './palette';
import { BANK_WIDTH, SURFACE } from './scene';
import type { SceneField } from './scene';
import { DECORATION_SPRITES } from './spriteData';
import { drawSprite } from './sprites';
import { TILE, decorations, isLightGrass } from './tileMap';

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function colorAt(field: SceneField, x: number, y: number): string {
  const k = y * SCREEN_WIDTH + x;
  const across = Math.abs(field.across[k]!);
  switch (field.surface[k]) {
    case SURFACE.river:
      return across > RIVER_WIDTH / 2 - 2 ? PALETTE.waterDeep : PALETTE.water;
    case SURFACE.bank:
      return across < RIVER_WIDTH / 2 + BANK_WIDTH / 2 ? PALETTE.sand : PALETTE.bank;
    case SURFACE.pool:
      return PALETTE.pool;
    case SURFACE.poolRim:
      return PALETTE.bank;
    case SURFACE.cliff:
      return (y - CLIFF.top) % 5 === 0 ? PALETTE.cliffDark : PALETTE.cliff;
    default: {
      // Flat grass tiles in two shades, with a sparse darker speckle.
      if ((x * 7 + y * 13) % 29 === 0) return PALETTE.grassDark;
      return isLightGrass(Math.floor(x / TILE), Math.floor(y / TILE)) ? PALETTE.grassLight : PALETTE.grass;
    }
  }
}

export function paintBackground(field: SceneField): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN_WIDTH;
  canvas.height = SCREEN_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  const image = ctx.createImageData(SCREEN_WIDTH, SCREEN_HEIGHT);
  const colors = new Map<string, [number, number, number]>();
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    for (let x = 0; x < SCREEN_WIDTH; x++) {
      const hex = colorAt(field, x, y);
      let c = colors.get(hex);
      if (!c) colors.set(hex, (c = rgb(hex)));
      const i = (y * SCREEN_WIDTH + x) * 4;
      image.data[i] = c[0];
      image.data[i + 1] = c[1];
      image.data[i + 2] = c[2];
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);

  for (const d of decorations()) {
    drawSprite(ctx, DECORATION_SPRITES[d.kind], d.col * TILE + TILE / 2, d.row * TILE + TILE / 2);
  }
  return canvas;
}
