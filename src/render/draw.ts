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
const COMPLETE_MS = 1800;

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
      x += Math.round(Math.sin(now / 1800 + phase) * 1.4);
    } else {
      // Gentle bobbing in two frames, a step every other time the water moves, so the two move
      // together. Half the tasks are a step behind the others, so they don't all bob at once.
      const offset = phase < Math.PI ? 0 : 1;
      y += Math.floor((waterStep(now) + offset) / 2) % 2;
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

/** How fast the light streaks drift downstream, in pixels per second. */
const SHIMMER_SPEED = 2;
/** Distance between one streak and the next along the river. */
const SHIMMER_SPACING = 20;
/** How far a streak's ends trail behind its middle, so it bows downstream like the current. */
const SHIMMER_BOW = 4;

/** The water's clock: how many pixels the streaks have moved. Floating tasks bob in time with it. */
function waterStep(now: number): number {
  return Math.floor((now / 1000) * SHIMMER_SPEED);
}

/**
 * Light streaks that drift slowly downstream, one pixel at a time. Each spans most of the river
 * and bows forward in the middle. Streaks differ in width, thickness and where they sit across,
 * and each is lumpy: thicker in some places than others, thinning toward its ends.
 */
function drawShimmer(ctx: CanvasRenderingContext2D, art: SceneArt, now: number): void {
  const half = RIVER_WIDTH / 2;
  const drift = waterStep(now);
  ctx.fillStyle = PALETTE.waterLight;
  for (const k of art.shimmer) {
    const across = art.field.across[k]!;
    const bow = Math.round(SHIMMER_BOW * (across / half) ** 2);
    const u = Math.floor(art.field.along[k]!) + bow - drift;
    const band = Math.floor(u / SHIMMER_SPACING);
    const into = u - band * SHIMMER_SPACING;
    if (into >= 8) continue;
    // Per streak: 60 to 95% of the river's width, nudged a little to one side, 2 to 5 px thick.
    const h = bandHash(band);
    const reach = half * (0.6 + (h % 8) * 0.05);
    const side = Math.abs(across - ((h >> 3) % 5) + 2);
    if (side >= reach) continue;
    // Lumps every 3 px across add 0 to 3 px; the outer part of the streak thins by 2.
    const lump = bandHash(band * 31 + Math.floor((across + half) / 3)) % 4;
    const thickness = 2 + ((h >> 6) % 4) + lump - (side > reach * 0.7 ? 2 : 0);
    if (into < Math.max(1, thickness)) ctx.fillRect(k % SCREEN_WIDTH, Math.floor(k / SCREEN_WIDTH), 1, 1);
  }
}

function bandHash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  return (Math.imul(h, 0xc2b2ae35) ^ (h >>> 16)) >>> 0;
}

/**
 * The falls: a short band of tumbling water from the river's end into the pool, in whatever
 * direction the river flows in, with stripes rushing along it and foam where it lands.
 */
function drawWaterfall(ctx: CanvasRenderingContext2D, layout: SceneLayout, now: number): void {
  const frame = Math.floor(now / 320) % 4;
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
  const r = 8 + (Math.floor(now / 1000) % 2);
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
