# Task River

A desktop task tracker where time is a river: tasks float from the source to a waterfall, reaching
it when due. Built with TypeScript, Canvas 2D and Tauri 2, targeting Linux for now.

The full spec is in `SPEC.md` (exported from the project's spec doc:
https://claude.ai/artifact/Su28o3a4pCCYy68RC4zLnS). Follow it; if something in it seems wrong or
underspecified, ask rather than guess.

## Layout

- `src/core/` — all logic: tasks, groups, daily series, progress, filters, notification timing,
  persistence, and the `Store`. Pure functions over immutable `AppData`; time, ids and randomness
  come in through `Ctx`/`Clock` so everything is testable. **No DOM, Canvas or Tauri imports here.**
- `src/render/` — (milestone 2) river path, tile map, sprites, animation loop. Reads from the core,
  never changes data directly.
- `src/ui/` — (milestone 3+) task card, task form, filter panel, tooltip.
- `tests/` — Vitest tests for the core.

## Rules

- Keep it simple: no UI or features beyond the spec.
- Every change to the core comes with tests. Run `npm test` and `npm run typecheck` before
  finishing any step.
- UI changes go through `store.update((data, ctx) => coreFunction(data, ctx, ...))`.
- Call `store.tick()` at launch and every 60 seconds; show the messages it returns with the app's
  `notify` command (`src-tauri/src/lib.rs`, using notify-rust), which opens the window when a
  notification is clicked. Tauri's notification plugin can't report clicks on Linux.
- Implement `TextStorage` for Tauri with the fs plugin, writing to a temp file and then renaming it.
  If `store.load()` throws, back the damaged file up and tell the user; never overwrite it.
- Tests run in UTC (`TZ=UTC` in the npm script); `tests/dst.test.ts` covers daylight saving.

## Commands

- `npm test` / `npm run test:watch` — core tests
- `npm run typecheck` — TypeScript check

## Milestones

1. Core — done.
2. Placeholder river: Tauri window, 320×180 canvas scaled by whole numbers with no smoothing,
   the river as a thick line along a spline, tasks as colored squares at their positions.
3. Interactions: hover title, click card (Done / Edit / Delete), undo, new-task form, N and F keys.
4. Groups and filters UI.
5. Daily tasks and notifications UI: repeat daily in the form, tray icon and menu, notifications,
   launch at login.
6. Placeholder art. 7. Polish and Linux packages (AppImage, .deb).
