// The new-task and edit-task form: a centred panel with title, days to the falls and group.
import { CoreError, DAY_MS, MAX_FLOW_DAYS, findTask, groupName } from '../core';
import type { Store } from '../core';
import { createAction, editAction } from './actions';
import type { TaskFormValues } from './actions';
import { el } from './dom';

/** Flow-time shortcuts under the days box, in days. */
const QUICK_PICKS = [1, 3, 7, 14, 30];

export class TaskForm {
  private readonly node = el('div', { className: 'modal-backdrop' });
  private readonly title = el('input', { type: 'text', maxLength: 80, required: true });
  private readonly flowDays = el('input', { type: 'number', min: '0.01', max: String(MAX_FLOW_DAYS), step: 'any' });
  private readonly group = el('input', { type: 'text', maxLength: 40, placeholder: 'None' });
  private readonly groupList = el('datalist', { id: 'group-names' });
  private readonly error = el('p', { className: 'error' });
  private readonly heading = el('h2');
  private readonly flowNote = el('p', { className: 'note' });
  private editingId: string | null = null;

  constructor(
    parent: HTMLElement,
    private readonly store: Store,
  ) {
    this.group.setAttribute('list', 'group-names');
    const form = el('form', { className: 'modal' }, [
      this.heading,
      el('label', {}, ['Title', this.title]),
      el('label', {}, ['Days until it reaches the falls', this.flowDays]),
      el(
        'div',
        { className: 'quick-picks' },
        QUICK_PICKS.map((days) =>
          el('button', {
            type: 'button',
            textContent: String(days),
            onclick: () => {
              if (!this.flowDays.disabled) this.flowDays.value = String(days);
            },
          }),
        ),
      ),
      this.flowNote,
      el('label', {}, ['Group (new names are created)', this.group, this.groupList]),
      this.error,
      el('div', { className: 'modal-actions' }, [
        el('button', { type: 'submit', textContent: 'Save', className: 'primary' }),
        el('button', { type: 'button', textContent: 'Cancel', onclick: () => this.close() }),
      ]),
    ]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.save();
    });
    this.node.append(form);
    this.node.hidden = true;
    this.node.addEventListener('pointerdown', (e) => {
      if (e.target === this.node) this.close();
    });
    parent.append(this.node);
  }

  get isOpen(): boolean {
    return !this.node.hidden;
  }

  openNew(): void {
    this.editingId = null;
    this.heading.textContent = 'New task';
    this.title.value = '';
    this.flowDays.value = '1';
    this.flowDays.disabled = false;
    this.flowNote.textContent = '';
    this.group.value = '';
    this.show();
  }

  openEdit(taskId: string): void {
    const task = findTask(this.store.data, taskId);
    this.editingId = taskId;
    this.heading.textContent = 'Edit task';
    this.title.value = task.title;
    this.flowDays.value = String(Math.round(((task.dueAt - task.createdAt) / DAY_MS) * 100) / 100);
    this.group.value = groupName(this.store.data, task.groupId) ?? '';
    const daily = task.seriesId !== null;
    this.flowDays.disabled = daily;
    this.flowNote.textContent = daily ? 'Daily tasks are due at a set time, so their length cannot change here.' : '';
    this.show();
  }

  close(): void {
    this.node.hidden = true;
  }

  private show(): void {
    this.error.textContent = '';
    this.groupList.replaceChildren(
      ...this.store.data.groups.map((g) => el('option', { value: g.name })),
    );
    this.node.hidden = false;
    this.title.focus();
  }

  private save(): void {
    const values: TaskFormValues = {
      title: this.title.value,
      flowDays: Number(this.flowDays.value),
      groupName: this.group.value,
    };
    try {
      if (this.editingId === null) createAction(this.store, values);
      else editAction(this.store, this.editingId, values);
      this.close();
    } catch (err) {
      this.error.textContent = err instanceof CoreError ? err.message : String(err);
    }
  }
}
