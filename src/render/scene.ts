// The still part of the scene, worked out once at start-up: what every pixel is (ground, bank,
// river, pool) and, for river pixels, how far along and across the river they lie, which is
// what the water animation needs. Pure, so tests can check that tasks always float on water.
import { RIVER_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH, insidePool } from './geometry';
import type { SceneLayout } from './geometry';

export const SURFACE = { ground: 0, bank: 1, river: 2, pool: 3, poolRim: 4 } as const;
export type Surface = (typeof SURFACE)[keyof typeof SURFACE];

/** Width of the sandy bank on each side of the river, in pixels. */
export const BANK_WIDTH = 2;

export interface SceneField {
  /** One SURFACE value per pixel, row by row. */
  surface: Uint8Array;
  /** For river pixels: distance along the river to the nearest point of its centreline. */
  along: Float32Array;
  /** For river pixels: signed distance from the centreline (positive = left of the flow). */
  across: Float32Array;
}

export function surfaceAt(field: SceneField, x: number, y: number): Surface {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= SCREEN_WIDTH || yi >= SCREEN_HEIGHT) return SURFACE.ground;
  return field.surface[yi * SCREEN_WIDTH + xi] as Surface;
}

export function buildSceneField(layout: SceneLayout): SceneField {
  const { river, pool } = layout;
  const size = SCREEN_WIDTH * SCREEN_HEIGHT;
  const nearest = new Float32Array(size).fill(Infinity);
  const along = new Float32Array(size);
  const across = new Float32Array(size);
  const reach = RIVER_WIDTH / 2 + BANK_WIDTH;

  // For each segment of the centreline, visit only the pixels near it.
  for (let i = 0; i < river.points.length - 1; i++) {
    const a = river.points[i]!;
    const b = river.points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    const len = Math.sqrt(len2);
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) - reach));
    const x1 = Math.min(SCREEN_WIDTH - 1, Math.ceil(Math.max(a.x, b.x) + reach));
    const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) - reach));
    const y1 = Math.min(SCREEN_HEIGHT - 1, Math.ceil(Math.max(a.y, b.y) + reach));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const u = Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / len2));
        const d = Math.hypot(a.x + u * dx - px, a.y + u * dy - py);
        const k = y * SCREEN_WIDTH + x;
        if (d < nearest[k]!) {
          nearest[k] = d;
          along[k] = river.cumulative[i]! + u * len;
          const side = (-dy * (px - a.x) + dx * (py - a.y)) / len;
          across[k] = side >= 0 ? d : -d;
        }
      }
    }
  }

  const surface = new Uint8Array(size);
  for (let y = 0; y < SCREEN_HEIGHT; y++) {
    for (let x = 0; x < SCREEN_WIDTH; x++) {
      const k = y * SCREEN_WIDTH + x;
      const px = x + 0.5;
      const py = y + 0.5;
      const d = nearest[k]!;
      let s: Surface = SURFACE.ground;
      // The river runs over the pool's rim where it flows in.
      if (insidePool(pool, px, py)) s = SURFACE.pool;
      else if (d < RIVER_WIDTH / 2) s = SURFACE.river;
      else if (insidePool(pool, px, py, 2)) s = SURFACE.poolRim;
      else if (d < reach) s = SURFACE.bank;
      surface[k] = s;
    }
  }
  return { surface, along, across };
}

/** River pixels away from the banks, where the moving light streaks are drawn. */
export function shimmerPixels(field: SceneField): number[] {
  const out: number[] = [];
  for (let k = 0; k < field.surface.length; k++) {
    // Not in the rounded end at the source, where every pixel is at the same distance along.
    if (field.surface[k] === SURFACE.river && Math.abs(field.across[k]!) < RIVER_WIDTH / 2 - 2 && field.along[k]! > 1) {
      out.push(k);
    }
  }
  return out;
}
