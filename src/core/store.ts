// The one stateful piece of the core: holds the current AppData, applies changes, saves after each
// one, and tells listeners (the renderer and UI) when something changed.
import type { AppData, Ctx } from './types';
import { createEmptyData } from './data';
import { deserialize, serialize } from './persistence';
import type { TextStorage } from './persistence';
import { tickSeries } from './series';
import { planNotifications } from './notifications';
import type { OutgoingMessage } from './notifications';

export interface Clock {
  now(): number;
  newId(): string;
  random(): number;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  newId: () => crypto.randomUUID(),
  random: () => Math.random(),
};

export type Listener = (data: AppData) => void;

export class Store {
  private current: AppData = createEmptyData();
  private listeners = new Set<Listener>();
  private saving: Promise<void> = Promise.resolve();
  private readonly launchedAt: number;

  constructor(
    private readonly storage: TextStorage,
    private readonly clock: Clock = systemClock,
  ) {
    this.launchedAt = clock.now();
  }

  get data(): AppData {
    return this.current;
  }

  private ctx(): Ctx {
    return { now: this.clock.now(), newId: () => this.clock.newId(), random: () => this.clock.random() };
  }

  /**
   * Loads the data file (or starts empty) and brings daily tasks up to date.
   * A damaged file is not overwritten: the error is thrown so the shell can back it up and tell the user.
   */
  async load(): Promise<void> {
    const text = await this.storage.read();
    this.current = text === null ? createEmptyData() : deserialize(text);
    this.update((d, ctx) => tickSeries(d, ctx));
  }

  /** Applies a change made by a core function, then saves and notifies listeners. */
  update(change: (data: AppData, ctx: Ctx) => AppData): void {
    const next = change(this.current, this.ctx());
    if (next === this.current) return;
    this.current = next;
    this.save();
    for (const l of this.listeners) l(next);
  }

  /** Call every minute: spawns and settles daily tasks, and returns notifications to show. */
  tick(): OutgoingMessage[] {
    this.update((d, ctx) => tickSeries(d, ctx));
    let messages: OutgoingMessage[] = [];
    this.update((d, ctx) => {
      const plan = planNotifications(d, ctx.now, this.launchedAt);
      messages = plan.messages;
      return plan.data;
    });
    return messages;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Resolves once every change so far has been written. */
  flush(): Promise<void> {
    return this.saving;
  }

  private save(): void {
    const text = serialize(this.current);
    // Writes are chained so they land in order; a failed write doesn't block later ones.
    this.saving = this.saving.catch(() => undefined).then(() => this.storage.write(text));
  }
}
