# Task River

A desktop task tracker where time is a river: each task floats from the source toward a
waterfall and reaches it when it's due. Overdue tasks wait in the pool below the falls.
Built with TypeScript, Canvas 2D and Tauri 2, for Linux for now.

## Using it

- **N** or the **+** button: new task. **F** or the funnel button: filter by group, due date or
  how far down the river a task is.
- Hover over a task to see its title. Click it for Done, Edit and Delete. Undo appears for a few
  seconds after Done.
- Tick "Repeat daily" in the task form for a daily task.
- The tray icon opens the window and has switches for notifications and launching at login.
  Closing the window keeps Task River running in the tray.

## Running it

Install Rust (`curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`) and Tauri's
system libraries. On Debian or Ubuntu:

```sh
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

For other distributions, see https://v2.tauri.app/start/prerequisites/. Then:

```sh
npm install
npm run tauri dev     # the desktop app
npm run dev           # or just the river in a browser, at http://localhost:1420, with demo tasks
npm run tauri build   # a release build
```

## Designing your own river

The river's course and the pool come from `assets/river.svg`. To design a new river, change
that file in Inkscape or another vector editor, then rebuild the app. The drawing is built into
the app, so it's the same river on every launch.

- **The river** is the path named `river`. Draw it as one continuous line from the source to the
  pool. Straight lines and curves both work. Sharp corners are rounded off automatically. The
  name can be the path's id or its label in Inkscape's Objects panel.
- **Keep the pool.** The circle or ellipse named `pool` is where overdue tasks wait, so the app
  won't start without it. The river must end inside it, and the falls go where the river first
  reaches its edge. Make the pool at least about twice as wide as the river if you want overdue
  tasks to sit side by side rather than on top of each other.
- **The page** (the SVG's viewBox) is fitted to the 320×180 screen, keeping its shape. A 16:9
  page fills the screen. Anything off the page isn't shown, and a river that starts off the page
  begins where it comes onto it.
- The river is always drawn 22 pixels wide on the 320×180 screen, whatever the stroke width in
  the drawing. Leave room between neighbouring stretches of river so the banks don't run together.
- Arcs aren't supported. If a shape won't load, select it and use **Path > Object to Path**.
- Scenery (trees, rocks, flowers, reeds) is scattered on the grass automatically, away from the
  water.

If the drawing can't be used, the app says what's wrong when it starts, for example
`assets/river.svg: no circle or ellipse named "pool"`. `npm test` checks the drawing too.

## Development

```sh
npm test            # core and rendering tests (run in UTC; tests/dst.test.ts covers daylight saving)
npm run typecheck
```

- `src/core/`: all task logic, pure functions over immutable data. No DOM, Canvas or Tauri here.
- `src/render/`: the river layout (`geometry.ts`, `svgRiver.ts`), the scene, sprites and drawing.
- `src/ui/`: the task card, task form, filter panel, tooltip and undo note.
- `src/shell/`: storage, notifications and the tray, in Tauri or the browser.
- `src-tauri/`: the Tauri app (Rust).

The full spec is the project's spec doc; `CLAUDE.md` has the rules and milestones.
