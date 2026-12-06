// The shell: opens the data, keeps the clock ticking, and draws the river every frame.
import { Store } from './core';
import { drawFrame } from './render/draw';
import { SCREEN_HEIGHT, SCREEN_WIDTH, buildRiver } from './render/geometry';
import { seedDemoTasks } from './shell/demo';
import { mountUi } from './ui/mount';
import './ui/ui.css';
import { createStorage } from './shell/storage';

const TICK_MS = 60_000;

/** Scales the canvas by the largest whole number that still fits the window. */
function fitCanvas(canvas: HTMLCanvasElement): void {
  const scale = Math.max(1, Math.floor(Math.min(innerWidth / SCREEN_WIDTH, innerHeight / SCREEN_HEIGHT)));
  canvas.style.width = `${SCREEN_WIDTH * scale}px`;
  canvas.style.height = `${SCREEN_HEIGHT * scale}px`;
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#river');
  if (!canvas) throw new Error('Missing #river canvas');
  canvas.width = SCREEN_WIDTH;
  canvas.height = SCREEN_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  ctx.imageSmoothingEnabled = false;
  fitCanvas(canvas);
  addEventListener('resize', () => fitCanvas(canvas));

  const storage = createStorage();
  const store = new Store(storage);

  try {
    await store.load();
  } catch (err) {
    // The damaged file is moved aside, never overwritten, and the user is told where it went.
    const kept = await storage.backupDamaged();
    alert(`Your task file could not be read, so it was saved as "${kept}". Starting with an empty river.\n\n${String(err)}`);
  }

  if (import.meta.env.DEV && store.data.tasks.length === 0) {
    store.update((data, c) => seedDemoTasks(data, c));
  }

  const river = buildRiver();
  mountUi(canvas, store, river);

  // Notifications come in milestone 5; until then the messages are only logged.
  const runTick = () => {
    for (const message of store.tick()) console.info('[notification]', message.title, message.body);
  };
  runTick();
  setInterval(runTick, TICK_MS);

  const frame = () => {
    drawFrame(ctx, store.data, Date.now(), river);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((err) => {
  console.error(err);
  alert(`Task River could not start: ${String(err)}`);
});
