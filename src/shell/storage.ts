// File access for the shell. The Tauri build keeps the data file in the app's data folder; a plain
// browser (used for development) keeps it in localStorage.
import type { TextStorage } from '../core';
import { BaseDirectory, exists, mkdir, readTextFile, rename, writeTextFile } from '@tauri-apps/plugin-fs';

export interface ShellStorage extends TextStorage {
  /**
   * Moves the data file aside so a damaged file is kept rather than overwritten.
   * Returns the name the old data was saved under.
   */
  backupDamaged(): Promise<string>;
}

const DATA_FILE = 'tasks.json';
const TEMP_FILE = 'tasks.json.tmp';
const BASE = { baseDir: BaseDirectory.AppData };

export class TauriStorage implements ShellStorage {
  async read(): Promise<string | null> {
    if (!(await exists(DATA_FILE, BASE))) return null;
    return readTextFile(DATA_FILE, BASE);
  }

  /** Writes a temp file, then renames it over the data file, so a crash never leaves a half-written file. */
  async write(text: string): Promise<void> {
    await mkdir('', { ...BASE, recursive: true });
    await writeTextFile(TEMP_FILE, text, BASE);
    await rename(TEMP_FILE, DATA_FILE, { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData });
  }

  async backupDamaged(): Promise<string> {
    const name = `tasks.damaged-${Date.now()}.json`;
    await rename(DATA_FILE, name, { oldPathBaseDir: BaseDirectory.AppData, newPathBaseDir: BaseDirectory.AppData });
    return name;
  }
}

export class BrowserStorage implements ShellStorage {
  constructor(private readonly key = 'task-river-data') {}

  async read(): Promise<string | null> {
    return localStorage.getItem(this.key);
  }

  async write(text: string): Promise<void> {
    localStorage.setItem(this.key, text);
  }

  async backupDamaged(): Promise<string> {
    const name = `${this.key}.damaged-${Date.now()}`;
    const text = localStorage.getItem(this.key);
    if (text !== null) localStorage.setItem(name, text);
    localStorage.removeItem(this.key);
    return name;
  }
}

export function createStorage(): ShellStorage {
  return '__TAURI_INTERNALS__' in window ? new TauriStorage() : new BrowserStorage();
}
