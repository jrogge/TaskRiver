// The undo note: after a task is completed, a note in a corner offers "Undo" for 5 seconds.
// This is the only undo in the app.
import { el } from './dom';

const SHOW_MS = 5000;

export class UndoNote {
  private readonly text = el('span');
  private readonly node = el('div', { className: 'undo-note' });
  private timer: ReturnType<typeof setTimeout> | null = null;
  private undo: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    this.node.append(this.text, el('button', { textContent: 'Undo', onclick: () => this.runUndo() }));
    this.node.hidden = true;
    parent.append(this.node);
  }

  show(message: string, undo: () => void): void {
    this.text.textContent = message;
    this.undo = undo;
    this.node.hidden = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.hide(), SHOW_MS);
  }

  hide(): void {
    this.node.hidden = true;
    this.undo = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private runUndo(): void {
    const undo = this.undo;
    this.hide();
    undo?.();
  }
}
