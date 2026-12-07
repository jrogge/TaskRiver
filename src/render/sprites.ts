// Turns the text sprites into small canvases once, then stamps them centred on a point.
import { SPRITE_LEGEND, SPRITE_SIZE } from './spriteData';

const cache = new Map<readonly string[], HTMLCanvasElement>();

function spriteCanvas(rows: readonly string[]): HTMLCanvasElement {
  let canvas = cache.get(rows);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const color = SPRITE_LEGEND[ch];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  cache.set(rows, canvas);
  return canvas;
}

export function drawSprite(ctx: CanvasRenderingContext2D, rows: readonly string[], cx: number, cy: number): void {
  ctx.drawImage(spriteCanvas(rows), Math.round(cx - SPRITE_SIZE / 2), Math.round(cy - SPRITE_SIZE / 2));
}
