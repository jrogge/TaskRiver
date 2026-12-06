// The filter panel (F key): choose which groups, due dates and progress to show.
import { clearFilter, setFilter } from '../core';
import type { Filter, Store } from '../core';
import { el } from './dom';

export class FilterPanel {
  private readonly node = el('div', { className: 'modal-backdrop' });
  private readonly body = el('form', { className: 'modal' });

  constructor(parent: HTMLElement, private readonly store: Store) {
    this.node.append(this.body);
    this.node.hidden = true;
    this.node.addEventListener('pointerdown', (e) => {
      if (e.target === this.node) this.close();
    });
    parent.append(this.node);
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  close(): void {
    this.node.hidden = true;
  }

  open(): void {
    this.render();
    this.node.hidden = false;
  }

  /** Redraws the panel from the current filter, e.g. after a group changed. */
  private render(): void {
    const data = this.store.data;
    const filter = data.filter;
    const apply = (next: Partial<Filter>) => {
      this.store.update((d) => setFilter(d, { ...d.filter, ...next }));
      this.render();
    };

    const groupBoxes = data.groups.map((g) => {
      const box = el('input', { type: 'checkbox', checked: filter.groupIds.includes(g.id) });
      box.addEventListener('change', () => {
        const ids = box.checked
          ? [...filter.groupIds, g.id]
          : filter.groupIds.filter((id) => id !== g.id);
        apply({ groupIds: ids });
      });
      return el('label', { className: 'check' }, [box, g.name]);
    });

    const ungrouped = el('input', { type: 'checkbox', checked: filter.includeUngrouped });
    ungrouped.addEventListener('change', () => apply({ includeUngrouped: ungrouped.checked }));

    const dueWithin = select(
      [
        ['', 'Any time'],
        ['1', 'Within 1 day'],
        ['3', 'Within 3 days'],
        ['7', 'Within 7 days'],
      ],
      filter.dueWithinDays === null ? '' : String(filter.dueWithinDays),
      (v) => apply({ dueWithinDays: v === '' ? null : Number(v) }),
    );

    const progress = select(
      [
        ['', 'Any'],
        ['0.25', 'At least 25% down the river'],
        ['0.5', 'At least 50% down the river'],
        ['0.75', 'At least 75% down the river'],
      ],
      filter.minProgress === null ? '' : String(filter.minProgress),
      (v) => apply({ minProgress: v === '' ? null : Number(v) }),
    );

    this.body.replaceChildren(
      el('h2', { textContent: 'Filter' }),
      el('fieldset', {}, [
        el('legend', { textContent: 'Groups (tasks in any ticked group)' }),
        ...groupBoxes,
        el('label', { className: 'check' }, [ungrouped, 'No group']),
      ]),
      el('label', {}, ['Due', dueWithin]),
      el('label', {}, ['Progress', progress]),
      el('div', { className: 'modal-actions' }, [
        el('button', {
          type: 'button',
          textContent: 'Show everything',
          onclick: () => {
            this.store.update((d) => clearFilter(d));
            this.render();
          },
        }),
        el('button', { type: 'button', textContent: 'Close', onclick: () => this.close() }),
      ]),
    );
  }
}

function select(options: Array<[string, string]>, value: string, onChange: (v: string) => void): HTMLSelectElement {
  const node = el(
    'select',
    {},
    options.map(([v, label]) => el('option', { value: v, textContent: label, selected: v === value })),
  );
  node.addEventListener('change', () => onChange(node.value));
  return node;
}
