// The shell: opens the data, keeps the clock ticking, and draws the river every frame.
import { Store, setSettings } from './core';
import { createSceneArt, drawFrame } from './render/draw';
import riverSvg from '../assets/river.svg?raw';
import { SCREEN_HEIGHT, SCREEN_WIDTH, buildLayout } from './render/geometry';
import { seedDemoTasks } from './shell/demo';
import { mountUi } from './ui/mount';
import './ui/ui.css';
import { createDesktop } from './shell/desktop';
import { BrowserStorage, createStorage } from './shell/storage';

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

  // Demo tasks only for the browser dev server, never in the desktop app's real data file.
  if (import.meta.env.DEV && storage instanceof BrowserStorage && store.data.tasks.length === 0) {
    store.update((data, c) => seedDemoTasks(data, c));
  }

  // The river's course and the pool come from assets/river.svg, built into the app.
  const layout = buildLayout(riverSvg);
  const art = createSceneArt(layout);
  mountUi(canvas, store, layout);

  // The tray menu holds the only settings; the data file is their source of truth.
  const desktop = createDesktop();
  desktop.onTrayToggle((setting) =>
    store.update((data) =>
      setSettings(
        data,
        setting === 'notifications'
          ? { notifications: !data.settings.notifications }
          : { launchAtLogin: !data.settings.launchAtLogin },
      ),
    ),
  );
  let shownSettings: typeof store.data.settings | null = null;
  const syncSettings = () => {
    if (store.data.settings === shownSettings) return;
    shownSettings = store.data.settings;
    desktop.applySettings(shownSettings).catch((err) => console.error('Could not apply settings', err));
  };
  syncSettings();
  store.subscribe(syncSettings);

  // At launch this also sends the catch-up message for anything that came due while closed.
  const runTick = () => {
    for (const message of store.tick()) {
      desktop.notify(message).catch((err) => console.error('Could not send a notification', err));
    }
  };
  runTick();
  setInterval(runTick, TICK_MS);

  const frame = () => {
    drawFrame(ctx, store.data, Date.now(), layout, art);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

start().catch((err) => {
  console.error(err);
  alert(`Task River could not start: ${String(err)}`);
});
