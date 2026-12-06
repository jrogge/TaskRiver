# Task River

A desktop task tracker where time is a river. This folder currently holds the core logic
(milestone 1) and its tests; the window, river and art come next.

## Run the tests

```sh
npm install
npm test
```

## Set up for the next milestone (Linux)

1. Install Rust: `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
2. Install Tauri's system libraries. On Debian or Ubuntu:

   ```sh
   sudo apt update
   sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
     libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
   ```

   For other distributions, see https://v2.tauri.app/start/prerequisites/
3. Put the spec in this folder as `SPEC.md` (export the spec doc as Markdown).
4. `git init && git add -A && git commit -m "Core logic"`
5. Start Claude Code here and ask it to build milestone 2 from `CLAUDE.md`.

## Using the core

```ts
import { Store, createTask, ensureGroup, visibleTasks, progress } from './src/core';

const store = new Store(storage); // storage: a TextStorage backed by a file
await store.load();

store.update((data, ctx) => {
  const { data: d1, group } = ensureGroup(data, ctx, 'Paper');
  return createTask(d1, ctx, { title: 'Write intro', flowDays: 3, groupId: group.id }).data;
});

for (const task of visibleTasks(store.data, Date.now())) {
  const p = progress(task, Date.now()); // 0 at the source, 1 at the waterfall
}

const messages = store.tick(); // every minute: daily tasks + notifications to show
```
