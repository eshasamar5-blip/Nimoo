#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use rusqlite::{Connection, OptionalExtension};
use std::{
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State,
};
type Db = Mutex<Connection>;
type Queue = Mutex<Vec<(i64, String)>>;
#[tauri::command]
fn load(db: State<Db>) -> Result<Option<String>, String> {
    db.lock()
        .unwrap()
        .query_row("SELECT data FROM settings WHERE id=1", [], |r| r.get(0))
        .optional()
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn save(db: State<Db>, data: String) -> Result<(), String> {
    db.lock()
        .unwrap()
        .execute("INSERT OR REPLACE INTO settings VALUES(1,?)", [data])
        .map(|_| ())
        .map_err(|e| e.to_string())
}
#[tauri::command]
fn schedule(queue: State<Queue>, events: Vec<(i64, String)>) {
    *queue.lock().unwrap() = events;
}
mod scheduler;
use scheduler::due;
#[tauri::command]
fn open_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
#[tauri::command]
fn companion(app: AppHandle, mode: u8) -> tauri::Result<()> {
    let w = app.get_webview_window("pet").unwrap();
    if mode == 0 {
        return w.hide();
    }
    let (x, y) = if mode == 3 {
        (325., 344.)
    } else if mode == 1 {
        (104., 104.)
    } else {
        (418., 180.)
    };
    w.set_size(tauri::LogicalSize::new(x, y))?;
    if let Some(m) = w.primary_monitor()? {
        let r = m.work_area();
        let s = m.scale_factor();
        w.set_position(tauri::PhysicalPosition::new(
            r.position.x + r.size.width as i32 - ((x + 8.) * s) as i32,
            r.position.y + r.size.height as i32 - (y * s) as i32,
        ))?;
    }
    w.show()
}
#[tauri::command]
fn calendar(url: String) -> Result<(), String> {
    if !url.starts_with("https://calendar.google.com/calendar/render?")
        || url.chars().any(|c| c.is_control() || c == '"')
    {
        return Err("Invalid calendar link".into());
    }
    std::process::Command::new("explorer.exe")
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|a, _, _| {
            open_main(a.clone())
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--tray"]),
        ))
        .manage(Queue::default())
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = Connection::open(dir.join("nimoo.sqlite"))?;
            db.execute_batch(
                "CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,data TEXT NOT NULL)",
            )?;
            // Both webviews start with create=false. A hidden auto-created webview
            // can invoke load before setup, even before its first show().
            if !app.manage(Db::new(db)) {
                return Err("Nimoo database was registered twice".into());
            }
            let windows = &app.config().app.windows;
            let pet_config = windows.iter().find(|w| w.label == "pet").ok_or("Missing pet window")?;
            let main_config = windows.iter().find(|w| w.label == "main").ok_or("Missing main window")?;
            let pet = tauri::WebviewWindowBuilder::from_config(app.handle(), pet_config)?.build()?;
            pet.set_focusable(false)?;
            let w = tauri::WebviewWindowBuilder::from_config(app.handle(), main_config)?.build()?;
            let menu = MenuBuilder::new(app)
                .text("today", "Open Nimoo")
                .text("settings", "Preferences")
                .text("toggle", "Show / hide companion")
                .text("preview", "Try reminder")
                .separator()
                .text("quit", "Quit Nimoo")
                .build()?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Nimoo • Prayer reminders")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|a, e| {
                    let id = e.id.as_ref();
                    if id == "quit" {
                        a.exit(0);
                        return;
                    }
                    if id == "today" || id == "settings" {
                        open_main(a.clone())
                    }
                    let _ = a.emit_to("main", "tray", id);
                })
                .on_tray_icon_event(|t, e| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = e
                    {
                        let _ = t.app_handle().emit_to("main", "tray", "menu");
                    }
                })
                .build(app)?;
            if !std::env::args().any(|a| a == "--tray") {
                w.show()?;
            }
            let a = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(3));
                let now = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs() as i64;
                let ids = due(&mut a.state::<Queue>().lock().unwrap(), now);
                for id in ids {
                    let _ = a.emit_to("main", "due", id);
                }
            });
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            load, save, schedule, companion, open_main, calendar
        ])
        .run(tauri::generate_context!())
        .expect("Nimoo startup failed")
}
