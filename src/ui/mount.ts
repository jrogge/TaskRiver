// Connects the canvas, keyboard and panels to the store. Mouse positions are mapped onto the
// 320×180 screen, then matched against where the tasks are drawn right now.
import type { Store } from '../core';
import { isFilterActive } from '../core';
import type { SceneLayout } from '../render/geometry';
import { SCREEN_HEIGHT, SCREEN_WIDTH } from '../render/geometry';
import { layoutTasks } from '../render/draw';
import type { PlacedTask } from '../render/draw';
import { completeAction, deleteAction, skipAction, stopRepeatingAction } from './actions';
import { Card } from './card';
import { el } from './dom';
import { FilterPanel } from './filterPanel';
import { TaskForm } from './taskForm';
import { Tooltip } from './tooltip';
import { UndoNote } from './undo';

const FUNNEL_SVG =
  '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 3h12l-5 6v4l-2 1V9z" fill="currentColor"/></svg>';

/** How close, in screen pixels, the pointer must be to a task to count as on it. */
const HIT_RADIUS = 7;

interface Hit {
  placed: PlacedTask;
  clientX: number;
  clientY: number;
}

export function mountUi(canvas: HTMLCanvasElement, store: Store, layout: SceneLayout): void {
  const layer = el('div', { className: 'ui-layer' });
  document.body.append(layer);

  const undoNote = new UndoNote(layer);
  const tooltip = new Tooltip(layer);
  const form = new TaskForm(layer, store);
  const filter = new FilterPanel(layer, store);
  const card = new Card(layer, store, {
    onDone: (id) => attempt(() => completeAction(store, undoNote, id)),
    onEdit: (id) => attempt(() => form.openEdit(id)),
    onDelete: (id) => attempt(() => deleteAction(store, id)),
    onSkip: (id) => attempt(() => skipAction(store, id)),
    onEditSeries: (seriesId) => attempt(() => form.openEditSeries(seriesId)),
    onStopRepeating: (seriesId) => attempt(() => stopRepeatingAction(store, seriesId)),
  });

  const openNewTask = () => {
    card.close();
    filter.close();
    attempt(() => form.openNew());
  };

  const funnel = el('button', {
    className: 'corner-button',
    title: 'Filter (F)',
    onclick: () => {
      card.close();
      filter.toggle();
    },
  });
  funnel.innerHTML = FUNNEL_SVG;
  const activeDot = el('span', { className: 'active-dot' });
  funnel.append(activeDot);
  const showFilterState = () => (activeDot.hidden = !isFilterActive(store.data.filter));
  showFilterState();
  store.subscribe(showFilterState);

  layer.append(
    el('div', { className: 'corner' }, [
      el('button', { className: 'corner-button', textContent: '+', title: 'New task (N)', onclick: openNewTask }),
      funnel,
    ]),
  );

  const pick = (clientX: number, clientY: number): Hit | null => {
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) * SCREEN_WIDTH) / rect.width;
    const y = ((clientY - rect.top) * SCREEN_HEIGHT) / rect.height;
    let best: PlacedTask | null = null;
    let bestDistance = HIT_RADIUS;
    for (const placed of layoutTasks(store.data, Date.now(), layout)) {
      const d = Math.hypot(placed.at.x - x, placed.at.y - y);
      if (d <= bestDistance) {
        best = placed;
        bestDistance = d;
      }
    }
    if (!best) return null;
    return {
      placed: best,
      clientX: rect.left + (best.at.x * rect.width) / SCREEN_WIDTH,
      clientY: rect.top + (best.at.y * rect.height) / SCREEN_HEIGHT,
    };
  };

  // Development only: lets scripted browser checks find tasks without reading pixels.
  if (import.meta.env.DEV) {
    const rectOf = () => canvas.getBoundingClientRect();
    Object.assign(window, {
      __taskRiverDebug: {
        taskPoints: () => {
          const rect = rectOf();
          return layoutTasks(store.data, Date.now(), layout).map((p) => ({
            id: p.task.id,
            title: p.task.title,
            x: rect.left + (p.at.x * rect.width) / SCREEN_WIDTH,
            y: rect.top + (p.at.y * rect.height) / SCREEN_HEIGHT,
          }));
        },
        data: () => store.data,
      },
    });
  }

  // Hover shows the title only; everything else is on the card.
  canvas.addEventListener('pointermove', (e) => {
    const hit = pick(e.clientX, e.clientY);
    canvas.style.cursor = hit ? 'pointer' : 'default';
    if (!hit || card.isOpen || form.isOpen) tooltip.hide();
    else tooltip.show(hit.placed.task.title, e.clientX, e.clientY);
  });
  canvas.addEventListener('pointerleave', () => tooltip.hide());

  canvas.addEventListener('click', (e) => {
    tooltip.hide();
    const hit = pick(e.clientX, e.clientY);
    if (hit) card.open(hit.placed.task.id, hit.clientX, hit.clientY);
    else card.close();
  });

  // Clicking anywhere outside the card closes it.
  document.addEventListener('pointerdown', (e) => {
    if (card.isOpen && !card.contains(e.target) && e.target !== canvas) card.close();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      card.close();
      form.close();
      filter.close();
      return;
    }
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === 'n' && !form.isOpen) {
      e.preventDefault();
      openNewTask();
    } else if (key === 'f' && !form.isOpen) {
      e.preventDefault();
      card.close();
      filter.toggle();
    }
  });
}

/** Runs a change from the UI; a rejected change is shown to the user instead of crashing. */
function attempt(action: () => unknown): void {
  try {
    action();
  } catch (err) {
    alert(err instanceof Error ? err.message : String(err));
  }
}
