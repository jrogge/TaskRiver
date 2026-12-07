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

## Building from source

Task River builds into a Linux package you install like any other app. You need:

- **Node.js** 20.19 or newer (22 or newer recommended), with npm.
- **Rust** (stable), installed with rustup:
  `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh`
- **Tauri's system libraries.** On Debian or Ubuntu:

  ```sh
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

  For other distributions, see https://v2.tauri.app/start/prerequisites/.

Then build:

```sh
git clone https://github.com/jrogge/TaskRiver.git
cd TaskRiver
npm install
npm run tauri build
```

The first build takes several minutes while Rust compiles everything, and it downloads the
AppImage packaging tools. Later builds are much faster. The packages end up in
`src-tauri/target/release/bundle/`:

| Package | File | Install with |
|---|---|---|
| Debian, Ubuntu | `deb/Task River_0.1.0_amd64.deb` | `sudo apt install "./src-tauri/target/release/bundle/deb/Task River_0.1.0_amd64.deb"` |
| Fedora, openSUSE | `rpm/Task River-0.1.0-1.x86_64.rpm` | `sudo dnf install "./src-tauri/target/release/bundle/rpm/Task River-0.1.0-1.x86_64.rpm"` |
| Any distribution | `appimage/Task River_0.1.0_amd64.AppImage` | Nothing to install: make it executable (`chmod +x`) and run it |
| Arch | `pacman/` (a `PKGBUILD` and a tarball) | `makepkg -si` in that folder |

To build only the package you want, name it, for example `npm run tauri build -- --bundles deb`.

After installing, Task River is in your applications menu. Your tasks are kept in
`~/.local/share/com.taskriver.desktop/tasks.json`. Uninstalling the app leaves that file, so a
reinstall picks up where you left off.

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

With the prerequisites above installed:

```sh
npm install
npm run tauri dev   # the desktop app, reloading as you edit
npm run dev         # or just the river in a browser, at http://localhost:1420, with demo tasks
npm test            # core and rendering tests (run in UTC; tests/dst.test.ts covers daylight saving)
npm run typecheck
```

`npm run tauri dev` uses the same tasks file as an installed copy. The browser version keeps its
own tasks in the browser and starts with demo tasks.

- `src/core/`: all task logic, pure functions over immutable data. No DOM, Canvas or Tauri here.
- `src/render/`: the river layout (`geometry.ts`, `svgRiver.ts`), the scene, sprites and drawing.
- `src/ui/`: the task card, task form, filter panel, tooltip and undo note.
- `src/shell/`: storage, notifications and the tray, in Tauri or the browser.
- `src-tauri/`: the Tauri app (Rust).

The full spec is the project's spec doc; `CLAUDE.md` has the rules and milestones.

## License

Task River is free software: you can redistribute it and/or modify it under the terms of the GNU
General Public License as published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without
even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
General Public License for more details.

You should have received a copy of the GNU General Public License along with this program, in
[`COPYING`](COPYING). If not, see <https://www.gnu.org/licenses/>.

The bundled font, Press Start 2P (`assets/fonts/press-start-2p.ttf`), is not covered by the GPL:
it is under the SIL Open Font License 1.1, in [`OFL.txt`](OFL.txt). Every package includes both
license files.
