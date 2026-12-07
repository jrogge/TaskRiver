// Draws one frame of the river. Reads the core's data; never changes it.
import type { AppData, Task } from '../core';
import { visibleTasks } from '../core';
import { paintBackground } from './background';
import { FALL_LENGTH, poolPosition, RIVER_WIDTH, SCREEN_WIDTH, splitTasks, taskPosition } from './geometry';
import type { Point, SceneLayout } from './geometry';
import { FLAG_PALETTE, PALETTE } from './palette';
import { buildSceneField, shimmerPixels } from './scene';
import type { SceneField } from './scene';
import { TASK_SPRITES } from './spriteData';
import { drawSprite } from './sprites';

export { FLAG_PALETTE };

/** How long the completion animation lasts. */
const COMPLETE_MS = 900;

export interface PlacedTask {
  task: Task;
  /** Screen position in the 320×180 canvas (before bobbing). */
  at: Point;
  /** The group's pennant color, or null for an ungrouped task. */
  flag: string | null;
  inPool: boolean;
}

/** Everything about the scene that is worked out once. */
export interface SceneArt {
  background: HTMLCanvasElement;
  field: SceneField;
  shimmer: number[];
}

export function createSceneArt(layout: SceneLayout): SceneArt {
  const field = buildSceneField(layout);
  return { background: paintBackground(field), field, shimmer: shimmerPixels(field) };
}

/** Where every visible task is drawn right now. Shared by the drawing and by mouse hit tests. */
export function layoutTasks(data: AppData, now: number, layout: SceneLayout): PlacedTask[] {
  const groupColor = new Map(data.groups.map((g) => [g.id, FLAG_PALETTE[g.color % FLAG_PALETTE.length]]));
  const flagFor = (task: Task) => (task.groupId === null ? null : (groupColor.get(task.groupId) ?? null));
  const { inRiver, inPool } = splitTasks(visibleTasks(data, now), now);
  const placed: PlacedTask[] = inRiver.map((task) => ({
    task,
    at: taskPosition(task, now, layout.river),
    flag: flagFor(task),
    inPool: false,
  }));
  inPool.forEach((task, i) => placed.push({ task, at: poolPosition(layout, i), flag: flagFor(task), inPool: true }));
  return placed;
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  data: AppData,
  now: number,
  layout: SceneLayout,
  art: SceneArt,
): void {
  ctx.drawImage(art.background, 0, 0);
  drawShimmer(ctx, art, now);
  drawWaterfall(ctx, layout, now);

  for (const p of layoutTasks(data, now, layout)) {
    const phase = phaseOf(p.task.id);
    let { x, y } = p.at;
    if (p.inPool) {
      // A slow, worried wobble for overdue tasks.
      x += Math.round(Math.sin(now / 900 + phase) * 1.4);
    } else {
      // Gentle bobbing in two frames.
      y += Math.floor((now + phase * 1000) / 600) % 2;
    }
    if (p.task.seriesId !== null) drawRipples(ctx, x, y, now);
    drawSprite(ctx, TASK_SPRITES[p.task.sprite], x, y);
    if (p.flag) drawPennant(ctx, x, y, p.flag);
  }

  drawCompletions(ctx, data, now, layout);
}

/** A stable number in [0, 2π) per task, so objects don't all move in step. */
function phaseOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ((h % 1000) / 1000) * Math.PI * 2;
}

function pixel(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

/** Light streaks that drift downstream, in 4 frames. */
function drawShimmer(ctx: CanvasRenderingContext2D, art: SceneArt, now: number): void {
  const frame = Math.floor(now / 250) % 4;
  ctx.fillStyle = PALETTE.waterLight;
  for (const k of art.shimmer) {
    const lane = Math.floor((art.field.across[k]! + RIVER_WIDTH / 2) / 4);
    const along = Math.floor(art.field.along[k]!) + lane * 9 - frame * 6;
    if (((along % 24) + 24) % 24 < 2) ctx.fillRect(k % SCREEN_WIDTH, Math.floor(k / SCREEN_WIDTH), 1, 1);
  }
}

/**
 * The falls: a short band of tumbling water from the river's end into the pool, in whatever
 * direction the river flows in, with stripes rushing along it and foam where it lands.
 */
function drawWaterfall(ctx: CanvasRenderingContext2D, layout: SceneLayout, now: number): void {
  const frame = Math.floor(now / 160) % 4;
  const { at, dir } = layout.falls;
  const half = RIVER_WIDTH / 2 - 2;
  const reach = FALL_LENGTH + half + 2;
  for (let y = Math.floor(at.y - reach); y <= Math.ceil(at.y + reach); y++) {
    for (let x = Math.floor(at.x - reach); x <= Math.ceil(at.x + reach); x++) {
      const dx = x + 0.5 - at.x;
      const dy = y + 0.5 - at.y;
      const along = dx * dir.x + dy * dir.y;
      const across = -dx * dir.y + dy * dir.x;
      if (along < 0 || along > FALL_LENGTH + 1 || Math.abs(across) > half) continue;
      if (along > FALL_LENGTH - 1) {
        // Foam where the water lands, flickering.
        if ((x + y + frame) % 3 !== 0) pixel(ctx, x, y, PALETTE.foam);
      } else if (Math.abs(across) > half - 1.5) {
        // Spray along the sides of the drop.
        if ((Math.floor(along) + frame) % 2 === 0) pixel(ctx, x, y, PALETTE.foam);
      } else {
        const wobble = (Math.round(across) * 5 + 70) % 7;
        const stripe = (((Math.floor(along) - frame * 3 + wobble) % 6) + 6) % 6 < 2;
        pixel(ctx, x, y, stripe ? PALETTE.waterLight : PALETTE.water);
      }
    }
  }
}

/** A daily task's ring of ripples, so habits are recognizable at a glance. */
function drawRipples(ctx: CanvasRenderingContext2D, x: number, y: number, now: number): void {
  const r = 8 + (Math.floor(now / 500) % 2);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    pixel(ctx, Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.6), PALETTE.waterLight);
  }
}

/** A tiny pennant on a pole at the object's top-right, in the group's color. */
function drawPennant(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  const poleX = Math.round(x) + 4;
  const top = Math.round(y) - 11;
  ctx.fillStyle = PALETTE.ink;
  ctx.fillRect(poleX, top, 1, 7);
  ctx.fillStyle = color;
  ctx.fillRect(poleX + 1, top, 4, 3);
}

/** Tasks completed in the last moment are lifted out of the water with a sparkle. */
function drawCompletions(ctx: CanvasRenderingContext2D, data: AppData, now: number, layout: SceneLayout): void {
  for (const task of data.tasks) {
    if (task.status !== 'done' || task.closedAt === null) continue;
    const elapsed = now - task.closedAt;
    if (elapsed < 0 || elapsed >= COMPLETE_MS) continue;
    const at: Point =
      task.closedAt < task.dueAt ? taskPosition(task, task.closedAt, layout.river) : { x: layout.pool.cx, y: layout.pool.cy };
    const t = elapsed / COMPLETE_MS;
    if (t < 0.55) drawSprite(ctx, TASK_SPRITES[task.sprite], at.x, at.y - Math.round(t * 18));
    const r = 3 + t * 10;
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const sx = Math.round(at.x + Math.cos(a) * r);
      const sy = Math.round(at.y - 4 + Math.sin(a) * r);
      const color = i % 2 === 0 ? PALETTE.foam : PALETTE.duck;
      pixel(ctx, sx, sy, color);
      if (t < 0.7) {
        pixel(ctx, sx - 1, sy, color);
        pixel(ctx, sx + 1, sy, color);
        pixel(ctx, sx, sy - 1, color);
        pixel(ctx, sx, sy + 1, color);
      }
    }
  }
}
