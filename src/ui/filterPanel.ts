// The filter panel (funnel button or F key): a checkbox per group plus "Ungrouped", a "due within
// __ days" box, an "at least __% down river" slider, and Clear. Changes apply live. Groups are also
// renamed and deleted here, since there is no separate group screen.
import { CoreError, clearFilter, deleteGroup, renameGroup, setFilter } from '../core';
import type { Filter, Group, Store } from '../core';
import { el } from './dom';

export class FilterPanel {
  private readonly node = el('form', { className: 'panel filter-panel' });
  /** The group being renamed, if any. */
  private renaming: string | null = null;
  /** The group whose Delete was pressed once and now asks to be confirmed. */
  private confirmingDelete: string | null = null;

  constructor(parent: HTMLElement, private readonly store: Store) {
    this.node.hidden = true;
    this.node.addEventListener('submit', (e) => e.preventDefault());
    parent.append(this.node);
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.renaming = null;
    this.confirmingDelete = null;
    this.render();
    this.node.hidden = false;
  }

  close(): void {
    this.node.hidden = true;
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.node.contains(target);
  }

  private apply(change: Partial<Filter>): void {
    this.store.update((d) => setFilter(d, { ...d.filter, ...change }));
  }

  private render(): void {
    const data = this.store.data;
    const filter = data.filter;

    const ungrouped = el('input', { type: 'checkbox', checked: filter.includeUngrouped });
    ungrouped.addEventListener('change', () => this.apply({ includeUngrouped: ungrouped.checked }));

    const dueWithin = el('input', {
      type: 'number',
      min: '0',
      step: 'any',
      placeholder: 'any',
      className: 'days-box',
      value: filter.dueWithinDays === null ? '' : String(filter.dueWithinDays),
    });
    dueWithin.addEventListener('input', () => {
      const v = dueWithin.value.trim();
      if (v === '') this.apply({ dueWithinDays: null });
      else if (Number.isFinite(Number(v)) && Number(v) >= 0) this.apply({ dueWithinDays: Number(v) });
    });

    const percent = filter.minProgress === null ? 0 : Math.round(filter.minProgress * 100);
    const slider = el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(percent) });
    const sliderLabel = el('span', { className: 'slider-value', textContent: percentLabel(percent) });
    slider.addEventListener('input', () => {
      const p = Number(slider.value);
      sliderLabel.textContent = percentLabel(p);
      this.apply({ minProgress: p === 0 ? null : p / 100 });
    });

    this.node.replaceChildren(
      el('h2', { textContent: 'Filter' }),
      // A plain box rather than a fieldset: WebKitGTK sometimes counts a legend's height twice,
      // so the panel changed size each time it was rebuilt (on Clear, or on reopening).
      el('div', { className: 'group-box', role: 'group' }, [
        el('div', { className: 'group-box-title', textContent: 'Groups' }),
        el('div', { className: 'group-list' }, [
          ...data.groups.map((g) => this.groupRow(g, filter)),
          el('label', { className: 'check' }, [ungrouped, 'Ungrouped']),
        ]),
      ]),
      el('label', { className: 'inline' }, ['Due within', dueWithin, 'days']),
      el('label', {}, [el('span', {}, ['Down river: ', sliderLabel]), slider]),
      el('div', { className: 'modal-actions' }, [
        el('button', {
          type: 'button',
          textContent: 'Clear',
          onclick: () => {
            this.store.update((d) => clearFilter(d));
            this.render();
          },
        }),
        el('button', { type: 'button', textContent: 'Close', onclick: () => this.close() }),
      ]),
    );
  }

  private groupRow(group: Group, filter: Filter): HTMLElement {
    if (this.renaming === group.id) return this.renameRow(group);

    const box = el('input', { type: 'checkbox', checked: filter.groupIds.includes(group.id) });
    box.addEventListener('change', () => {
      const current = this.store.data.filter.groupIds;
      this.apply({ groupIds: box.checked ? [...current, group.id] : current.filter((id) => id !== group.id) });
    });

    const confirming = this.confirmingDelete === group.id;
    return el('div', { className: 'group-row' }, [
      el('label', { className: 'check' }, [box, group.name]),
      el('button', {
        type: 'button',
        className: 'small',
        textContent: 'Rename',
        onclick: () => {
          this.renaming = group.id;
          this.confirmingDelete = null;
          this.render();
        },
      }),
      el('button', {
        type: 'button',
        className: confirming ? 'small danger strong' : 'small danger',
        textContent: confirming ? 'Sure?' : 'Delete',
        title: 'Its tasks stay in the river, ungrouped',
        onclick: () => {
          if (!confirming) {
            this.confirmingDelete = group.id;
          } else {
            this.store.update((d) => deleteGroup(d, group.id));
            this.confirmingDelete = null;
          }
          this.render();
        },
      }),
    ]);
  }

  private renameRow(group: Group): HTMLElement {
    const input = el('input', { type: 'text', value: group.name, maxLength: 40 });
    const error = el('div', { className: 'error' });
    const save = () => {
      try {
        this.store.update((d) => renameGroup(d, group.id, input.value));
        this.renaming = null;
        this.render();
      } catch (err) {
        error.textContent = err instanceof CoreError ? err.message : String(err);
      }
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        save();
      }
    });
    queueMicrotask(() => input.select());
    return el('div', { className: 'group-rename' }, [
      el('div', { className: 'group-row' }, [
        input,
        el('button', { type: 'button', className: 'small', textContent: 'Save', onclick: save }),
        el('button', {
          type: 'button',
          className: 'small',
          textContent: 'Cancel',
          onclick: () => {
            this.renaming = null;
            this.render();
          },
        }),
      ]),
      error,
    ]);
  }
}

function percentLabel(p: number): string {
  return p === 0 ? 'any' : `at least ${p}%`;
}
