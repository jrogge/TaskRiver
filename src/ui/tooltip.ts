// The hover tooltip: a task's title, and nothing else.
import { el, placeNear } from './dom';

export class Tooltip {
  private readonly node = el('div', { className: 'tooltip' });

  constructor(parent: HTMLElement) {
    this.node.hidden = true;
    parent.append(this.node);
  }

  show(title: string, x: number, y: number): void {
    this.node.textContent = title;
    this.node.hidden = false;
    placeNear(this.node, x, y);
  }

  hide(): void {
    this.node.hidden = true;
  }
}
