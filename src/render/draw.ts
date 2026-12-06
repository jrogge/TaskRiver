// Draws one frame of the river. Reads the core's data; never changes it.
import type { AppData, Task } from '../core';
import { visibleTasks } from '../core';
import { poolPosition, riverPointAt, RIVER_WIDTH, SCREEN_HEIGHT, SCREEN_WIDTH, splitTasks, taskPosition } from './geometry';
import type { Point, River } from './geometry';

const BACKGROUND = '#16202c';
const RIVER_COLOR = '#2f6f9f';
const WATERFALL_COLOR = '#d8ecf7';
const UNGROUPED_COLOR = '#e8e8e8';

/** Colors for groups, indexed by Group.color (0 to GROUP_COLOR_COUNT - 1). */
export const FLAG_PALETTE = [
  '#e4572e',
  '#f3a712',
  '#a7c957',
  '#2a9d8f',
  '#577590',
  '#9b5de5',
  '#f15bb5',
  '#8d6e63',
];

const SQUARE = 4;

export interface PlacedTask {
  task: Task;
  /** Screen position in the 320×180 canvas. */
  at: Point;
  color: string;
}

/** Where every visible task is drawn right now. Shared by the drawing and by mouse hit tests. */
export function layoutTasks(data: AppData, now: number, river: River): PlacedTask[] {
  const groupColor = new Map(data.groups.map((g) => [g.id, FLAG_PALETTE[g.color % FLAG_PALETTE.length]]));
  const { inRiver, inPool } = splitTasks(visibleTasks(data, now), now);
  const placed: PlacedTask[] = inRiver.map((task) => ({
    task,
    at: taskPosition(task, now, river),
    color: colorFor(task.groupId, groupColor),
  }));
  inPool.forEach((task, i) => {
    placed.push({ task, at: poolPosition(i), color: colorFor(task.groupId, groupColor) });
  });
  return placed;
}

export function drawFrame(ctx: CanvasRenderingContext2D, data: AppData, now: number, river: River): void {
  ctx.fillStyle = BACKGROUND;
  ctx.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);

  drawRiver(ctx, river);
  drawWaterfall(ctx, river);

  for (const p of layoutTasks(data, now, river)) {
    drawSquare(ctx, p.at.x, p.at.y, p.color);
  }
}

function colorFor(groupId: string | null, groupColor: Map<string, string | undefined>): string {
  if (groupId === null) return UNGROUPED_COLOR;
  return groupColor.get(groupId) ?? UNGROUPED_COLOR;
}

function drawRiver(ctx: CanvasRenderingContext2D, river: River): void {
  ctx.beginPath();
  river.points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = RIVER_COLOR;
  ctx.lineWidth = RIVER_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** A short white bar across the river at its end, standing in for the waterfall. */
function drawWaterfall(ctx: CanvasRenderingContext2D, river: River): void {
  const end = riverPointAt(river, 1);
  ctx.beginPath();
  ctx.moveTo(end.x + end.nx * RIVER_WIDTH * 0.6, end.y + end.ny * RIVER_WIDTH * 0.6);
  ctx.lineTo(end.x - end.nx * RIVER_WIDTH * 0.6, end.y - end.ny * RIVER_WIDTH * 0.6);
  ctx.lineWidth = 2;
  ctx.strokeStyle = WATERFALL_COLOR;
  ctx.stroke();
}

function drawSquare(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x - SQUARE / 2), Math.round(y - SQUARE / 2), SQUARE, SQUARE);
}
