// The desktop shell. The window holds the whole app; this file adds what only the OS side can do:
// a tray icon whose menu is the app's only settings, notifications that open the app when clicked,
// and closing the window to the tray so notifications keep arriving. The settings themselves live in the app's data file; the web side
// tells the tray which boxes to tick (sync_tray) and hears about clicks ("tray-toggle").
use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State, WindowEvent, Wry,
};

struct TrayChecks {
    notifications: CheckMenuItem<Wry>,
    launch_at_login: CheckMenuItem<Wry>,
}

#[tauri::command]
fn sync_tray(checks: State<TrayChecks>, notifications: bool, launch_at_login: bool) -> Result<(), String> {
    checks.notifications.set_checked(notifications).map_err(|e| e.to_string())?;
    checks.launch_at_login.set_checked(launch_at_login).map_err(|e| e.to_string())?;
    Ok(())
}

/// Shows a desktop notification. Clicking it opens the app's window. The notification plugin can't
/// tell when a notification is clicked on Linux, so this talks to the notification service itself.
#[tauri::command]
fn notify(app: AppHandle, title: String, body: String) {
    // Showing and then waiting for the click both block, so they get a thread of their own.
    std::thread::spawn(move || {
        let mut notification = notify_rust::Notification::new();
        notification.appname("Task River").icon("task-river").summary(&title).body(&body);
        #[cfg(all(unix, not(target_os = "macos")))]
        {
            // "default" is the action for a click on the notification itself; it gets no button.
            notification.action("default", "Open Task River");
            match notification.show() {
                Ok(handle) => handle.wait_for_action(|action| {
                    if action == "default" {
                        show_main_window(&app);
                    }
                }),
                Err(err) => eprintln!("Could not show a notification: {err}"),
            }
        }
        #[cfg(not(all(unix, not(target_os = "macos"))))]
        if let Err(err) = notification.show() {
            eprintln!("Could not show a notification: {err}");
        }
    });
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .invoke_handler(tauri::generate_handler![sync_tray, notify])
        .setup(|app| {
            let open = MenuItem::with_id(app, "open", "Open", true, None::<&str>)?;
            let notifications = CheckMenuItem::with_id(app, "notifications", "Notifications", true, true, None::<&str>)?;
            let launch_at_login = CheckMenuItem::with_id(app, "launchAtLogin", "Launch at login", true, true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(
                app,
                &[
                    &open,
                    &PredefinedMenuItem::separator(app)?,
                    &notifications,
                    &launch_at_login,
                    &PredefinedMenuItem::separator(app)?,
                    &quit,
                ],
            )?;
            let icon = app.default_window_icon().cloned().ok_or("the app has no icon")?;
            TrayIconBuilder::with_id("main")
                .icon(icon)
                .tooltip("Task River")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main_window(app),
                    "quit" => app.exit(0),
                    key @ ("notifications" | "launchAtLogin") => {
                        let _ = app.emit("tray-toggle", key.to_string());
                    }
                    _ => {}
                })
                .build(app)?;
            app.manage(TrayChecks { notifications, launch_at_login });
            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window hides it; Quit in the tray menu ends the app.
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Task River");
}
