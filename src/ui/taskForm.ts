// The task form: new task, edit task, or edit a daily series. Title, flow days (with quick picks),
// group (pick one or type a new name) and "Repeat daily", which swaps flow days for a due time and
// shows "Count missed days". Enter saves, Esc cancels.
import { CoreError, DAY_MS, MAX_FLOW_DAYS, findSeries, findTask, groupName } from '../core';
import type { Store } from '../core';
import { createAction, createDailyAction, editAction, editSeriesAction } from './actions';
import { el } from './dom';

/** Flow-time shortcuts under the days box, in days. */
const QUICK_PICKS = [1, 3, 7, 14, 30];
const DEFAULT_DUE_TIME = '21:00';

type Mode = { kind: 'new' } | { kind: 'editTask'; taskId: string } | { kind: 'editSeries'; seriesId: string };

export class TaskForm {
  private readonly node = el('div', { className: 'modal-backdrop' });
  private readonly heading = el('h2');
  private readonly title = el('input', { type: 'text', maxLength: 80, required: true });
  private readonly flowDays = el('input', { type: 'number', min: '0.01', max: String(MAX_FLOW_DAYS), step: 'any' });
  private readonly flowSection = el('div', { className: 'form-section' });
  private readonly flowNote = el('p', { className: 'note' });
  private readonly group = el('input', { type: 'text', maxLength: 40, placeholder: 'None' });
  private readonly groupList = el('datalist', { id: 'group-names' });
  private readonly repeatDaily = el('input', { type: 'checkbox' });
  private readonly repeatLabel = el('label', { className: 'check' }, [this.repeatDaily, 'Repeat daily']);
  private readonly dueTime = el('input', { type: 'time', required: true });
  private readonly trackMissed = el('input', { type: 'checkbox' });
  private readonly dailySection = el('div', { className: 'form-section' });
  private readonly error = el('p', { className: 'error' });
  private mode: Mode = { kind: 'new' };

  constructor(
    parent: HTMLElement,
    private readonly store: Store,
  ) {
    this.group.setAttribute('list', 'group-names');
    this.flowSection.append(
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
    );
    this.dailySection.append(
      el('label', {}, ['Due every day at', this.dueTime]),
      el('label', { className: 'check' }, [this.trackMissed, 'Count missed days']),
    );
    this.repeatDaily.addEventListener('change', () => this.showRepeat());

    const form = el('form', { className: 'modal' }, [
      this.heading,
      el('label', {}, ['Title', this.title]),
      this.repeatLabel,
      this.flowSection,
      this.dailySection,
      el('label', {}, ['Group (pick one or type a new name)', this.group, this.groupList]),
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
    this.mode = { kind: 'new' };
    this.heading.textContent = 'New task';
    this.title.value = '';
    this.flowDays.value = '1';
    this.flowDays.disabled = false;
    this.flowNote.textContent = '';
    this.group.value = '';
    this.repeatDaily.checked = false;
    this.repeatDaily.disabled = false;
    this.repeatLabel.hidden = false;
    this.dueTime.value = DEFAULT_DUE_TIME;
    this.trackMissed.checked = false;
    this.show();
  }

  openEdit(taskId: string): void {
    const task = findTask(this.store.data, taskId);
    this.mode = { kind: 'editTask', taskId };
    this.heading.textContent = 'Edit task';
    this.title.value = task.title;
    this.flowDays.value = String(Math.round(((task.dueAt - task.createdAt) / DAY_MS) * 100) / 100);
    this.group.value = groupName(this.store.data, task.groupId) ?? '';
    const daily = task.seriesId !== null;
    this.flowDays.disabled = daily;
    this.flowNote.textContent = daily ? 'Daily tasks are due at a set time; use Edit series to change it.' : '';
    this.repeatDaily.checked = false;
    this.repeatLabel.hidden = true;
    this.show();
  }

  openEditSeries(seriesId: string): void {
    const series = findSeries(this.store.data, seriesId);
    this.mode = { kind: 'editSeries', seriesId };
    this.heading.textContent = 'Edit daily task';
    this.title.value = series.title;
    this.group.value = groupName(this.store.data, series.groupId) ?? '';
    this.repeatDaily.checked = true;
    this.repeatDaily.disabled = true;
    this.repeatLabel.hidden = false;
    this.dueTime.value = series.rule.dueTime;
    this.trackMissed.checked = series.trackMissed;
    this.show();
  }

  close(): void {
    this.node.hidden = true;
  }

  private showRepeat(): void {
    const daily = this.repeatDaily.checked;
    this.flowSection.hidden = daily;
    this.dailySection.hidden = !daily;
  }

  private show(): void {
    this.error.textContent = '';
    this.groupList.replaceChildren(...this.store.data.groups.map((g) => el('option', { value: g.name })));
    this.showRepeat();
    this.node.hidden = false;
    this.title.focus();
  }

  private save(): void {
    const common = { title: this.title.value, groupName: this.group.value };
    const daily = { ...common, dueTime: this.dueTime.value, trackMissed: this.trackMissed.checked };
    try {
      const mode = this.mode;
      if (mode.kind === 'editSeries') editSeriesAction(this.store, mode.seriesId, daily);
      else if (mode.kind === 'editTask') editAction(this.store, mode.taskId, { ...common, flowDays: Number(this.flowDays.value) });
      else if (this.repeatDaily.checked) createDailyAction(this.store, daily);
      else createAction(this.store, { ...common, flowDays: Number(this.flowDays.value) });
      this.close();
    } catch (err) {
      this.error.textContent = err instanceof CoreError ? err.message : String(err);
    }
  }
}
