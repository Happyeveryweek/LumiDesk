#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod shortcut;
mod storage;
mod weather;
mod window;

use commands::{ambient, calendar, config, dialogs, todos};
use storage::{backup, db::Database};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, DragDropEvent, Manager, WindowEvent,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_global_shortcut::ShortcutState;
use window::manager::{self, hide_main_window, show_main_window};

fn install_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "唤出 / 收起侧栏", true, None::<&str>)?;
    let mini = MenuItem::with_id(app, "mini", "切换精简小窗", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "打开设置", true, None::<&str>)?;
    let edge = MenuItem::with_id(app, "edge", "切换右侧贴边唤出", true, None::<&str>)?;
    let divider = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &mini, &settings, &edge, &divider, &quit])?;
    let mut tray = TrayIconBuilder::with_id("lumidesk-tray")
        .tooltip("LumiDesk")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| {
            let result = match event.id().as_ref() {
                "toggle" => manager::toggle_main(app),
                "mini" => manager::toggle_mini(app),
                "settings" => manager::open_settings(app),
                "edge" => config::toggle_edge_trigger_now(app.clone()),
                "quit" => {
                    app.exit(0);
                    Ok(())
                }
                _ => Ok(()),
            };
            if result.is_err() {
                eprintln!("LumiDesk: tray operation failed");
            }
        })
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                let _ = manager::toggle_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            let task = app.clone();
            let _ = app.run_on_main_thread(move || {
                if task.try_state::<config::ConfigState>().is_some() {
                    let _ = show_main_window(task, Some(false));
                }
            });
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        let task = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let _ = manager::toggle_main(&task);
                        });
                    }
                })
                .build(),
        )
        .manage(manager::WindowState::default())
        .setup(|app| {
            let loaded = (|| {
                let root = storage::config::data_directory()?;
                let database = Database::open(root)?;
                let (settings, first_launch) = config::ConfigState::load(&database.root)?;
                Ok::<_, String>((database, settings, first_launch))
            })();
            let (database, settings, first_launch) = match loaded {
                Ok(values) => values,
                Err(message) => {
                    let task = app.handle().clone();
                    app.dialog()
                        .message(message)
                        .title("LumiDesk 本地数据")
                        .kind(MessageDialogKind::Error)
                        .show(move |_| task.exit(1));
                    return Ok(());
                }
            };
            app.manage(database);
            app.manage(settings);
            install_tray(app.handle())?;
            config::initialize_autostart(app.handle());
            config::register_default_hotkey(app.handle());
            manager::initialize(app.handle())?;
            if first_launch || config::current(app.handle()).city_mode == config::CityMode::Auto {
                let task = app.handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = weather::auto_refresh_location(task, first_launch, true).await;
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::Focused(false) => manager::handle_blur(window.app_handle()),
                WindowEvent::Focused(true) => manager::invalidate_blur(window.app_handle()),
                WindowEvent::DragDrop(DragDropEvent::Enter { .. })
                | WindowEvent::DragDrop(DragDropEvent::Over { .. }) => {
                    manager::handle_drag_over(window.app_handle());
                }
                WindowEvent::DragDrop(DragDropEvent::Leave) => {
                    manager::handle_drag_leave(window.app_handle());
                }
                WindowEvent::DragDrop(DragDropEvent::Drop { paths, .. }) => {
                    manager::handle_drag_drop(window.app_handle(), paths.clone());
                }
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    let _ = hide_main_window(window.app_handle().clone());
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            show_main_window,
            hide_main_window,
            manager::enter_mini_window,
            manager::main_scene_ready,
            manager::set_blur_pinned,
            manager::get_layer_state,
            manager::start_edge_drag,
            manager::start_main_drag,
            config::get_config,
            config::save_config,
            dialogs::pick_local_file,
            dialogs::pick_local_folder,
            calendar::get_holidays_override,
            weather::auto_locate_city,
            weather::set_city_mode,
            weather::search_cities,
            weather::set_manual_city,
            weather::get_weather,
            weather::get_cached_weather,
            shortcut::open_data_directory,
            shortcut::list_shortcuts,
            shortcut::add_shortcut,
            shortcut::delete_shortcut,
            shortcut::launch_shortcut,
            shortcut::reorder_shortcuts,
            shortcut::shortcut_presets,
            todos::get_active_todo_count,
            todos::list_todos,
            todos::upsert_todo,
            todos::toggle_todo,
            todos::toggle_pin_todo,
            todos::delete_todo,
            todos::clear_completed_todos,
            todos::reorder_todos,
            ambient::fetch_bing_wallpapers,
            ambient::load_wallpaper_data,
            ambient::list_favorite_wallpapers,
            ambient::toggle_favorite_wallpaper,
            ambient::block_wallpaper,
            ambient::fetch_online_quote,
            ambient::list_favorite_quotes,
            ambient::toggle_favorite_quote,
            backup::export_backup_json,
            backup::import_backup_json,
        ])
        .run(tauri::generate_context!())
        .expect("failed to run LumiDesk");
}
