# River Tasks — Project Spec

Dec 3, 2026 · @Joseph

## Overview

River Tasks is a single-window desktop task tracker where time is a river. Each task is a small object that floats from the river's source to a waterfall; reaching the waterfall means the task is due. Completing a task lifts it out of the water.

Guiding principles:

- **The river is the interface.** Almost everything is seen and done in the scene itself. Extra UI exists only for creating, editing and filtering tasks.
- **As simple as possible.** No accounts, sync, priorities, tags or settings screens in v1.
- **Cute, readable pixel art.** Visual complexity on the level of Stardew Valley, Celeste, Into the Breach or Hyper Light Drifter: a small palette, chunky tiles, a few lively animations.
- **Logic separate from rendering.** A small, tested core (tasks, groups, progress, filters, storage) that the renderer only reads from.

## Core concepts

A task's place on the river is the share of its own time that has passed: it enters at the source when created and reaches the waterfall exactly when due.

- **Flow time.** Chosen when the task is created, in days and hours. Due time = created time + flow time.
- **Progress.** A number from 0 to 1, computed, never stored:

```latex
\text{progress} = \operatorname{clamp}\left(\frac{\text{now} - \text{created}}{\text{due} - \text{created}},\ 0,\ 1\right)
```

- **Position.** Progress maps to distance along the river's path by arc length, so 50% progress sits halfway along the winding river, not halfway across the window.
- **Speed is relative.** A 2-day task and a 30-day task at the same spot are each halfway through their own time; the first is due in 1 day, the second in 15. Faster tasks visibly drift further between sessions. This was chosen over a river that spans a fixed calendar period.
- **The waterfall.** A task whose progress reaches 1 goes over the falls and settles in a small **overdue pool** at the bottom, where it stays, bobbing, until completed or deleted.
- **Completion.** Completing a task lifts it out of the river with a short animation. Completed tasks are kept in storage (with their completion time) but never drawn.

**Daily tasks.** A daily task is a repeating series that drops a fresh object into the river once per day. Each day's copy (an *instance*) is a normal task with a 1-day flow time: it enters the source 24 hours before its due time and reaches the waterfall at that time of day, e.g. 9:00 pm.

## Data model

Two record types, Task and Group; everything else is derived.

**Task**

| Field | Type | Notes |
| --- | --- | --- |
| id | string (UUID) |  |
| title | string | Required, one line |
| groupId | string or null | At most one group per task |
| seriesId | string or null | Set when the task is one day's instance of a repeating series |
| createdAt | timestamp | Where this task's river starts (for an instance: due time minus 24 hours) |
| dueAt | timestamp | createdAt + flow days; stored so edits are simple |
| status | open, done, missed or skipped | Only open tasks are in the river; missed and skipped are used by daily instances only |
| closedAt | timestamp or null | When it became done or missed |
| notified | set of soon, due | Which notifications have already been sent, so none repeat |
| sprite | string | Which floating object it is drawn as (e.g. leaf, paper boat), picked at random on creation |
| lane | number 0–1 | Sideways position across the river's width, picked at random on creation so tasks don't stack |

**Group**

| Field | Type | Notes |
| --- | --- | --- |
| id | string (UUID) |  |
| name | string | e.g. "Paper" |
| color | palette index | One of \~8 flag colors, assigned in order |

**Series** (a repeating task)

| Field | Type | Notes |
| --- | --- | --- |
| id | string (UUID) |  |
| title, groupId, sprite | as on Task | Copied to each new instance |
| rule | `{ kind: "daily", dueTime: "21:00" }` | A tagged union, so later rules (`weekdays`, `everyNDays`, `weekly`, `monthly`) add new kinds without changing storage |
| trackMissed | boolean | Off by default; when on, the task card shows how many days were missed |
| lastSpawnedDueAt | timestamp or null | Due time of the newest instance made; stops the same day being made twice, even after a skip |
| stoppedAt | timestamp or null | Set when the user stops repeating; no new instances after this |

**Derived (computed on read, never stored):** progress, flow days (dueAt − createdAt), time remaining (dueAt − now), isOverdue (progress = 1).

## Back-end behavior

The core is a plain module with no rendering code. Every function that depends on time takes `now` as an argument, so it can be tested with a fake clock.

### Task operations

- **Create** (title, flow time in days and hours, optional group). Flow time must be > 0; anything from an hour to a year is allowed.
- **Complete.** Sets status to done and closedAt. **Undo** is available for a few seconds afterward (the only undo in the app).
- **Edit** title, group, the whole trip (flow time) and the time left (time until it's due), either or both:
  - **Time left only:** dueAt = now + time left; createdAt moves so the trip keeps its length.
  - **Whole trip only:** dueAt stays; createdAt moves so the trip has the new length.
  - **Both:** dueAt = now + time left, createdAt = dueAt − whole trip.
  - The time left can't be more than the whole trip. Either way the task jumps to its new position. Daily instances have no times to edit here; their due time comes from the series.
- **Delete.** Removes the task permanently.

### Groups

- **Create** a group by typing a new name in the task form; no separate group screen.
- **Rename** or **delete** a group from the filter panel. Deleting a group leaves its tasks in the river, ungrouped.
- Each task in a group is still created, timed and completed on its own. A group has no due date of its own.
- A group with no open tasks still exists until deleted, so a project can be refilled later.

### Filters

A filter is a set of optional conditions. Conditions of different kinds combine with AND; groups inside the group condition combine with OR.

| Condition | Matches a task when | Example |
| --- | --- | --- |
| Groups | its group is any of the chosen groups ("Ungrouped" is a choice too) | Paper OR Taxes |
| Due within X days | dueAt − now ≤ X days (overdue tasks always match) | Due within 3 days |
| At least X% down river | progress ≥ X / 100 | At least 75% |

- Example: "Paper OR Taxes, due within 7 days" shows tasks from either group that are due this week.
- Tasks that don't match are hidden from the river. An empty filter shows everything.
- Completed tasks never match.
- The current filter is remembered between launches. There are no saved or named filters in v1.

### Daily recurring tasks

- **Create** from the normal task form by ticking "Repeat daily", choosing a due time (default 9:00 pm) and, optionally, "Count missed days". This makes a Series and today's instance at once.
- **Spawning.** A pure core function `spawnInstances(series, tasks, now)` makes any instance whose day has started and whose due time is later than `lastSpawnedDueAt`. It runs at launch and every minute.
- **Missed days leave quietly.** Because the next day's instance enters the river just as the current one reaches the falls, an unfinished instance waits in the pool for one day. When the next instance comes due, the waiting one becomes *missed* and leaves the overdue pool. Each series has at most one object in the pool.
- **App closed for days.** Only today's instance appears in the river. Days that passed while the app was closed are recorded as missed instances that are never shown, so the count below stays accurate.
- **Missed-day count.** Missed instances are kept in storage. When `trackMissed` is on, the task card shows e.g. "Missed 5 days · 2 in the last 30". The count comes from stored instances, so turning it on later still shows the full history. Skipped days don't count.
- **Instance actions:** Done (as any task), **Skip today** (status skipped, not counted as missed), **Edit series** (title, group, due time, count setting; applies to today's instance and all later ones), **Stop repeating** (sets stoppedAt and removes today's instance).
- Instances can be filtered like any task; they belong to the series' group.

### Notifications

- **Two per task**, sent as native OS notifications:
  - **Nearing the falls** at 75% progress. This scales with flow time: 6 hours before due for a 1-day task, 7.5 days before for a 30-day task.
  - **Over the falls** when the task becomes due.
- **Daily instances** notify the same way.
- **No repeats.** Each task records which notifications were sent. A pure core function `dueNotifications(tasks, now)` returns what to send; the shell checks every minute.
- **Catch-up.** Anything that came due while the app was not running is grouped into one notification at launch, e.g. "3 tasks went over the falls while you were away."
- **Clicking** a notification opens the window.
- **Staying awake.** Closing the window hides it; the app keeps running in the system tray (menu bar on macOS) so notifications still arrive. Its tray menu is the app's only settings: Open, Notifications on/off, Launch at login (on by default), Quit.

### Persistence

- One JSON file in the app's data folder holding `{ version, tasks, groups, filter }`.
- Written after every change, via write-to-temp-then-rename so a crash can't corrupt it.
- `version` allows simple migrations later. A few hundred tasks is far below any performance concern.

## Front end

One fixed scene viewed from above at a slight angle: a river winds back and forth across the window and pours over a waterfall into the overdue pool. The river's course and the pool come from a drawing, `assets/river.svg` (see Scene).

### Art direction

- **Resolution.** Drawn at 320 × 180 pixels and scaled up by a whole number (4× = 1280 × 720) with no smoothing, letterboxed if the window's shape doesn't match. Same approach as Celeste.
- **Tiles.** 16 × 16 pixel grass tiles in two shades; the banks, water and scenery are placed around the river from the drawing.
- **Palette.** One fixed palette of about 24 colors; soft greens and blues for the land and water, warm accents for task objects and group flags.
- **Font.** Press Start 2P (CodeMan38, SIL Open Font License), an 8 px pixel font, for all text, including the forms; sizes are multiples of 8 px.
- **Motion.** Light streaks drift slowly down the river, about 2 pixels a second, one pixel at a time; each spans most of the river's width and is uneven in thickness. Foam at the falls; the waterfall loops; task objects bob gently in step with the water and rotate a little with the current. A couple of ambient touches (swaying reeds, an occasional fish jump) at most.

### Scene

- The river's course comes from `assets/river.svg`, built into the app. Users can design a new river by editing that file in Inkscape or any vector editor:
  - The path named `river` (its id or its Inkscape label) is the centerline, drawn from the source to the pool as one continuous line. Sharp corners are rounded automatically; arcs must be converted with Path > Object to Path.
  - The circle or ellipse named `pool` is the overdue pool. It is required, and the river must end inside it. The falls are where the river first reaches the pool's edge, pouring the way the river flows.
  - The drawing's viewBox is fitted to the 320 × 180 screen, keeping its shape. A river that starts off the page begins where it comes onto the screen.
  - The river is always drawn 22 pixels wide. Its arc length, from the source to the falls, is the time axis.
- Overdue tasks get spots in the pool, kept clear of the falling water where possible.
- Banks have grass, a few rocks, trees and reeds for character, scattered automatically (the same way every launch) and kept away from the water so they never cover tasks.
- Optional later touch: tint the scene by the real time of day (morning, dusk, night).

### Task objects

- Each task is a 12–16 px sprite: leaf, paper boat, bottle, rubber duck, lily pad, small log, and so on.
- A task in a group carries a tiny pennant in the group's color.
- A daily task uses the same sprite every day, with a small ring of ripples around it, so habits are recognizable at a glance.
- The task's `lane` sets its sideways position across the river so tasks at similar progress don't overlap.
- Overdue tasks in the pool get a slow, worried wobble (no red alarms).

### Interactions

| Action | How |
| --- | --- |
| See a task's title | Hover: a small tooltip with the title only. No labels are shown otherwise. |
| Complete | Click a task to open its card, then "Done"; the object is scooped out with a sparkle |
| Undo completion | "Undo" note in a corner for 5 seconds |
| Edit or delete | Same card: "Edit" or "Delete" |
| Add a task | "+" button in a corner, or the N key |
| Filter | Funnel button in a corner, or the F key |

**Task card** (opens on click, next to the object; Esc or a click elsewhere closes it): title, group, due date and time with "in 2 days" or "3 days late", flow time, how far down river (e.g. 64%), and the action buttons. A daily task's card also shows its daily due time and, if counting is on, its missed-day count.

### Forms (the only UI outside the scene)

- **New / edit task:** title, flow time (a days box and an hours box, with quick picks 1, 3, 7, 14, 30 days), group (pick an existing one or type a new name), and a "Repeat daily" checkbox. Ticking it swaps flow time for a due time and shows a "Count missed days" checkbox. When editing, the form shows both "Whole trip, source to falls" and "Time left", each in days and hours; a box left untouched keeps its exact value. Enter saves, Esc cancels.
- **Daily task card actions:** Done, Skip today, Edit series, Stop repeating.
- **Filter panel:** a checkbox per group plus "Ungrouped", a "due within \_\_ days" box, an "at least \_\_% down river" slider, and "Clear". Changes apply live; tasks that don't match are hidden completely. The funnel button shows a dot while a filter is active.
- **Tray menu:** Open, Notifications on/off, Launch at login, Quit.
- Panels are small and pixel-styled, drawn over the scene, never separate windows.

## Tech stack & architecture

Chosen: **TypeScript + HTML Canvas, packaged as a desktop app with Tauri.** Canvas handles crisp pixel art well; HTML gives the task form and filter panel real text input for free; Tauri produces a small native Linux app (macOS and Windows can be added later from the same code).

&#91;embedded content: app architecture · 4 parts\]

The renderer never changes data: it asks the core for the visible tasks and their progress at the current moment, every frame, and draws them.

| Piece | Choice |
| --- | --- |
| Language | TypeScript |
| Rendering | Canvas 2D, image smoothing off, integer scaling |
| Desktop shell | Tauri 2, with its fs and autostart plugins and built-in tray icon; notifications through notify-rust, so a click can open the window |
| Build | Vite |
| Tests | Vitest, for the core only |
| Art tools | Aseprite (or any pixel editor) exporting PNG sprite sheets |

Suggested layout:

- `src/core/` — model, progress, filter, store (all pure, all tested)
- `src/render/` — river layout (from `assets/river.svg`), scenery, sprites, animation loop
- `src/ui/` — task form, filter panel, popover, tooltip
- `assets/` — the river drawing (`river.svg`); later, tileset, object sprites, pixel font

## Out of scope (v1)

- Accounts, cloud sync, mobile, and macOS or Windows builds (Linux only for now)
- Snoozing, or choosing when each notification fires
- Repeat rules other than daily (planned next: weekdays, every N days, weekly, monthly)
- Nested groups, or more than one group per task
- Priorities, tags, notes, attachments
- A history or list view of completed tasks
- Saved or named filters
- Calendar import or export
- Sound (a nice later addition: a soft water loop and a splash on completion)

## Milestones

Each milestone ends with something runnable; art comes last so the logic is settled before pixels are polished.

1. **Core.** Task, group and series models, progress, filters, daily spawning, notification timing, JSON storage, with tests using a fake clock.
2. **Placeholder river.** Tauri window, 320 × 180 integer-scaled canvas, a river drawn as a thick line along the spline, tasks as colored squares at the right positions.
3. **Interactions.** Hover tooltip, click popover (Done, Edit, Delete), undo, new-task form, keyboard shortcuts.
4. **Groups and filters.** Group pennants, group creation in the task form, filter panel, filter remembered between launches.
5. **Daily tasks and notifications.** Repeat daily in the form, instance popover, tray icon and menu, OS notifications, catch-up at launch, launch at login.
6. **Placeholder art.** Very basic art: flat-color tiles, a simple looping waterfall, one or two frames per sprite, a free pixel font. Enough to feel like the river; the full art described above comes after v1 works.
7. **Polish and package.** Small ambient touches, app icon, Linux packages (AppImage and .deb).

## Decisions

Settled on Dec 3, 2026; the sections above already reflect them.

- **River:** relative. Each task's position is the share of its own flow time that has passed.
- **Filtering:** tasks that don't match are hidden.
- **Labels:** none by default; the title on hover; full details on click.
- **Missed daily tasks:** leave the river quietly, with an optional per-task count of missed days.
- **Nearing-the-falls notification:** at 75% down river.
- **Art:** very basic placeholder art first.
- **Stack:** TypeScript, Canvas and Tauri.
- **Platform:** Linux only for now.
