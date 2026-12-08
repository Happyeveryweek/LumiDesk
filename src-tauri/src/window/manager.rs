use super::{drop_target, fullscreen, win32_effects};
use crate::commands::config::{self, AppConfig, WindowPosition};
use serde::Serialize;
use std::{
    path::PathBuf,
    sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering::SeqCst},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow, WebviewWindowBuilder};
use tokio::time::{sleep, Instant};

const BLUR_DELAY: Duration = Duration::from_millis(120);
const DRAG_POLL: Duration = Duration::from_millis(60);
const DRAG_TIMEOUT: Duration = Duration::from_secs(20);
const DROP_GRACE: Duration = Duration::from_millis(500);
const EDGE_DRAG_POLL: Duration = Duration::from_millis(10);
const EDGE_DRAG_TIMEOUT: Duration = Duration::from_secs(30);
const OVERLAY_LEAVE_POLL: Duration = Duration::from_millis(160);
const OVERLAY_LEAVE_MARGIN_PX: i32 = 14;

const LAYER_HIDDEN: u8 = 0;
const LAYER_MINI: u8 = 1;
const LAYER_OVERLAY: u8 = 2;

#[derive(Clone, Serialize)]
struct Visibility<'a> {
    window: &'a str,
    visible: bool,
}

#[derive(Clone, Serialize)]
struct LayerStatePayload<'a> {
    layer: &'a str,
}

#[derive(Default)]
pub struct WindowState {
    layer: AtomicU8,
    ignore_blur_lock: AtomicBool,
    blur_pinned: AtomicBool,
    main_locked: AtomicBool,
    drag_over_main: AtomicBool,
    dragging_main: AtomicBool,
    dragging_edge: AtomicBool,
    blur_generation: AtomicU64,
    edge_monitor_generation: AtomicU64,
    overlay_watch_generation: AtomicU64,
}

impl WindowState {
    fn blur_protected(&self) -> bool {
        self.ignore_blur_lock.load(SeqCst)
            || self.blur_pinned.load(SeqCst)
            || self.main_locked.load(SeqCst)
            || self.drag_over_main.load(SeqCst)
            || self.dragging_main.load(SeqCst)
    }

    fn blur_pending(&self, generation: u64) -> bool {
        self.blur_generation.load(SeqCst) == generation && !self.blur_protected()
    }

    fn layer_name(&self) -> &'static str {
        match self.layer.load(SeqCst) {
            LAYER_MINI => "mini",
            LAYER_OVERLAY => "overlay",
            _ => "hidden",
        }
    }
}

pub fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    window(app, "main")
}

fn window(app: &AppHandle, label: &str) -> Result<WebviewWindow, String> {
    app.get_webview_window(label)
        .ok_or_else(|| format!("窗口 {label} 不可用"))
}

fn emit_layer(app: &AppHandle, layer: u8) {
    let state = app.state::<WindowState>();
    state.layer.store(layer, SeqCst);
    let _ = app.emit_to(
        "main",
        "lumi://layer-state",
        LayerStatePayload {
            layer: state.layer_name(),
        },
    );
}

#[tauri::command]
pub fn get_layer_state(app: AppHandle) -> String {
    app.state::<WindowState>().layer_name().to_owned()
}

pub fn initialize(app: &AppHandle) -> Result<(), String> {
    let main = main_window(app)?;
    win32_effects::apply(&main);
    drop_target::attach(&main);
    let current = config::current(app);
    app.state::<WindowState>()
        .main_locked
        .store(current.main_locked, SeqCst);
    sync_edge_monitor(app, &current)?;
    show_main_window(app.clone(), Some(false))
}

pub fn handle_blur(app: &AppHandle) {
    let state = app.state::<WindowState>();
    if state.blur_protected() || state.layer.load(SeqCst) != LAYER_OVERLAY {
        return;
    }
    let generation = state.blur_generation.fetch_add(1, SeqCst) + 1;
    let pressed_on_blur = win32_effects::left_button_down();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if !pressed_on_blur {
            sleep(BLUR_DELAY).await;
        }
        let state = app.state::<WindowState>();
        if pressed_on_blur || win32_effects::left_button_down() {
            let deadline = Instant::now() + DRAG_TIMEOUT;
            while win32_effects::left_button_down() {
                if !state.blur_pending(generation) || Instant::now() >= deadline {
                    return;
                }
                sleep(DRAG_POLL).await;
            }
            let over_main = state.drag_over_main.load(SeqCst)
                || main_window(&app)
                    .map(|main| win32_effects::cursor_in_window(&main, 12))
                    .unwrap_or(false);
            if over_main {
                sleep(DROP_GRACE).await;
            } else {
                sleep(BLUR_DELAY).await;
            }
        }
        let task = app.clone();
        let _ = app.run_on_main_thread(move || {
            let state = task.state::<WindowState>();
            let Ok(main) = main_window(&task) else {
                return;
            };
            if state.blur_pending(generation)
                && state.layer.load(SeqCst) == LAYER_OVERLAY
                && !win32_effects::left_button_down()
                && !win32_effects::cursor_in_window(&main, 8)
                && main.is_visible().unwrap_or(false)
                && !main.is_focused().unwrap_or(true)
            {
                let _ = dismiss_main_overlay(task);
            }
        });
    });
}

pub fn handle_drag_over(app: &AppHandle) {
    let state = app.state::<WindowState>();
    let was_over = state.drag_over_main.swap(true, SeqCst);
    invalidate_blur(app);
    if !was_over {
        let _ = app.emit_to("main", "lumi://drag-over", true);
    }
}

pub fn handle_drag_leave(app: &AppHandle) {
    let state = app.state::<WindowState>();
    if state.drag_over_main.swap(false, SeqCst) {
        let _ = app.emit_to("main", "lumi://drag-over", false);
    }
    if state.layer.load(SeqCst) == LAYER_OVERLAY {
        if let Ok(main) = main_window(app) {
            if main.is_visible().unwrap_or(false) && !main.is_focused().unwrap_or(true) {
                handle_blur(app);
            }
        }
    }
}

pub fn handle_drag_drop(app: &AppHandle, paths: Vec<PathBuf>) {
    let state = app.state::<WindowState>();
    state.drag_over_main.store(false, SeqCst);
    let _ = app.emit_to("main", "lumi://drag-over", false);
    invalidate_blur(app);
    if state.layer.load(SeqCst) == LAYER_MINI {
        let _ = show_main_window(app.clone(), Some(false));
    } else if state.layer.load(SeqCst) == LAYER_OVERLAY {
        if let Ok(main) = main_window(app) {
            let _ = main.set_focus();
        }
    }
    if let Some(path) = paths.into_iter().next() {
        crate::shortcut::accept_drop(app, path);
    }
}

#[tauri::command]
pub fn set_blur_pinned(window: WebviewWindow, pinned: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("该操作仅适用于主窗口".into());
    }
    let app = window.app_handle();
    app.state::<WindowState>().blur_pinned.store(pinned, SeqCst);
    if pinned {
        invalidate_blur(app);
        drop_target::sync(&window);
    }
    Ok(())
}

pub fn invalidate_blur(app: &AppHandle) {
    app.state::<WindowState>()
        .blur_generation
        .fetch_add(1, SeqCst);
}

pub struct DialogBlurGuard(AppHandle);

impl DialogBlurGuard {
    pub fn begin(app: &AppHandle) -> Result<Self, String> {
        app.state::<WindowState>()
            .ignore_blur_lock
            .compare_exchange(false, true, SeqCst, SeqCst)
            .map_err(|_| "请先完成当前系统对话框".to_owned())?;
        invalidate_blur(app);
        Ok(Self(app.clone()))
    }
}

impl Drop for DialogBlurGuard {
    fn drop(&mut self) {
        let task = self.0.clone();
        let result = self.0.run_on_main_thread(move || {
            if task.state::<WindowState>().layer.load(SeqCst) == LAYER_OVERLAY {
                if let Ok(main) = main_window(&task) {
                    let _ = main.set_focus();
                }
            }
            invalidate_blur(&task);
            task.state::<WindowState>()
                .ignore_blur_lock
                .store(false, SeqCst);
        });
        if result.is_err() {
            self.0
                .state::<WindowState>()
                .ignore_blur_lock
                .store(false, SeqCst);
        }
    }
}

pub fn set_visible(window: &WebviewWindow, visible: bool) -> Result<(), String> {
    if visible {
        window.show()
    } else {
        window.hide()
    }
    .map_err(|error| error.to_string())?;
    let result = window
        .emit(
            "lumi://visibility",
            Visibility {
                window: window.label(),
                visible,
            },
        )
        .map_err(|error| error.to_string());
    win32_effects::set_webview_memory_target(window, visible);
    result
}

#[tauri::command]
pub fn main_scene_ready(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("该操作仅适用于主窗口".into());
    }
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1500)).await;
        let main = window.clone();
        let _ = window.run_on_main_thread(move || {
            if matches!(main.is_visible(), Ok(false)) {
                win32_effects::set_webview_memory_target(&main, false);
            }
        });
    });
    Ok(())
}

fn ensure_edge(app: &AppHandle) -> Result<WebviewWindow, String> {
    if let Some(edge) = app.get_webview_window("edge") {
        return Ok(edge);
    }
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|config| config.label == "edge")
        .ok_or("缺少右侧贴边唤出窗口配置")?;
    let edge = WebviewWindowBuilder::from_config(app, config)
        .and_then(|builder| builder.build())
        .map_err(|error| error.to_string())?;
    win32_effects::apply(&edge);
    Ok(edge)
}

fn should_show_edge(layer: u8, fullscreen_silence: bool, fullscreen_active: bool) -> bool {
    layer == LAYER_HIDDEN && (!fullscreen_silence || !fullscreen_active)
}

fn refresh_edge(app: &AppHandle, reposition: bool) -> Result<(), String> {
    let current = config::current(app);
    let state = app.state::<WindowState>();
    if !current.edge_trigger_enabled {
        if let Some(edge) = app.get_webview_window("edge") {
            set_visible(&edge, false)?;
            edge.destroy().map_err(|error| error.to_string())?;
        }
        return Ok(());
    }
    let edge = ensure_edge(app)?;
    let visible = should_show_edge(
        state.layer.load(SeqCst),
        current.fullscreen_silence,
        fullscreen::active(),
    );
    let was_visible = edge.is_visible().map_err(|e| e.to_string())?;
    if visible && !state.dragging_edge.load(SeqCst) && (reposition || !was_visible) {
        win32_effects::position_edge(&edge, current.edge_position_ratio)
            .map_err(|e| e.to_string())?;
    }
    if was_visible != visible {
        set_visible(&edge, visible)?;
        if visible {
            let _ = win32_effects::position_edge(&edge, current.edge_position_ratio);
        }
    }
    Ok(())
}

fn sync_edge_monitor(app: &AppHandle, current: &AppConfig) -> Result<(), String> {
    let state = app.state::<WindowState>();
    let generation = state.edge_monitor_generation.fetch_add(1, SeqCst) + 1;
    refresh_edge(app, true)?;
    if !current.edge_trigger_enabled {
        return Ok(());
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(2)).await;
            if app
                .state::<WindowState>()
                .edge_monitor_generation
                .load(SeqCst)
                != generation
            {
                return;
            }
            let task = app.clone();
            if app
                .run_on_main_thread(move || {
                    let _ = refresh_edge(&task, true);
                })
                .is_err()
            {
                return;
            }
        }
    });
    Ok(())
}

fn watch_overlay_leave(app: &AppHandle, start_entered: bool) {
    let state = app.state::<WindowState>();
    let generation = state.overlay_watch_generation.fetch_add(1, SeqCst) + 1;
    let current = config::current(app);
    if !current.edge_auto_dismiss || current.main_locked || state.main_locked.load(SeqCst) {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let mut entered_once = start_entered
            || main_window(&app)
                .map(|main| win32_effects::cursor_in_window(&main, OVERLAY_LEAVE_MARGIN_PX))
                .unwrap_or(false);
        let mut outside_ticks = 0u8;
        loop {
            sleep(OVERLAY_LEAVE_POLL).await;
            let state = app.state::<WindowState>();
            if state.overlay_watch_generation.load(SeqCst) != generation
                || state.layer.load(SeqCst) != LAYER_OVERLAY
            {
                return;
            }
            if !config::current(&app).edge_auto_dismiss {
                return;
            }
            if state.blur_protected() || win32_effects::left_button_down() {
                outside_ticks = 0;
                continue;
            }
            let Ok(main) = main_window(&app) else {
                return;
            };
            if !main.is_visible().unwrap_or(false) {
                return;
            }
            if win32_effects::cursor_in_window(&main, OVERLAY_LEAVE_MARGIN_PX) {
                entered_once = true;
                outside_ticks = 0;
            } else if entered_once {
                outside_ticks += 1;
                if outside_ticks >= 2 {
                    let task = app.clone();
                    let _ = app.run_on_main_thread(move || {
                        let state = task.state::<WindowState>();
                        if state.overlay_watch_generation.load(SeqCst) == generation
                            && state.layer.load(SeqCst) == LAYER_OVERLAY
                            && !state.blur_protected()
                            && !win32_effects::left_button_down()
                            && main_window(&task)
                                .map(|w| !win32_effects::cursor_in_window(&w, OVERLAY_LEAVE_MARGIN_PX))
                                .unwrap_or(false)
                        {
                            let _ = dismiss_main_overlay(task);
                        }
                    });
                    return;
                }
            }
        }
    });
}

pub fn sync_config_windows(
    app: &AppHandle,
    previous: &AppConfig,
    next: &AppConfig,
    reposition_main: bool,
) -> Result<(), String> {
    let state = app.state::<WindowState>();
    let current_layer = state.layer.load(SeqCst);
    state.main_locked.store(next.main_locked, SeqCst);
    if current_layer == LAYER_MINI
        && (reposition_main || previous.mini_always_on_top != next.mini_always_on_top)
    {
        let main = main_window(app)?;
        let sink_on_unpin = previous.mini_always_on_top && !next.mini_always_on_top;
        win32_effects::position_mini(
            &main,
            next.mini_position,
            next.mini_always_on_top,
            sink_on_unpin,
        )
        .map_err(|e| e.to_string())?;
    } else if current_layer == LAYER_OVERLAY && reposition_main {
        let main = main_window(app)?;
        win32_effects::position_main(&main, next.main_position, false)
            .map_err(|e| e.to_string())?;
    }
    if previous.main_locked != next.main_locked {
        if next.main_locked {
            invalidate_blur(app);
            state.overlay_watch_generation.fetch_add(1, SeqCst);
            if current_layer == LAYER_OVERLAY {
                if let Ok(main) = main_window(app) {
                    let _ = win32_effects::set_topmost(&main, true, false);
                }
            }
        } else if current_layer == LAYER_OVERLAY && next.edge_auto_dismiss {
            watch_overlay_leave(app, true);
        }
    } else if previous.edge_auto_dismiss != next.edge_auto_dismiss && current_layer == LAYER_OVERLAY
    {
        if next.edge_auto_dismiss && !next.main_locked {
            watch_overlay_leave(app, false);
        } else {
            state.overlay_watch_generation.fetch_add(1, SeqCst);
        }
    }
    sync_edge_monitor(app, next)
}

#[tauri::command]
pub fn start_edge_drag(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "edge" {
        return Err("该操作仅适用于右侧贴边窗口".into());
    }
    let app = window.app_handle().clone();
    let state = app.state::<WindowState>();
    if state
        .dragging_edge
        .compare_exchange(false, true, SeqCst, SeqCst)
        .is_err()
    {
        return Ok(());
    }
    let Some(cursor) = win32_effects::cursor_position() else {
        state.dragging_edge.store(false, SeqCst);
        return Ok(());
    };
    let Some(rect) = win32_effects::window_rect(&window) else {
        state.dragging_edge.store(false, SeqCst);
        return Ok(());
    };
    let grab_offset_y = cursor.y - rect.top;
    let initial_ratio = config::current(&app).edge_position_ratio;
    tauri::async_runtime::spawn(async move {
        let deadline = Instant::now() + EDGE_DRAG_TIMEOUT;
        let mut last_ratio = initial_ratio;
        let mut last_cursor_y = cursor.y;
        while win32_effects::left_button_down() && Instant::now() < deadline {
            if let Some(pos) = win32_effects::cursor_position() {
                if pos.y != last_cursor_y {
                    last_cursor_y = pos.y;
                    if let Ok(ratio) =
                        win32_effects::move_edge_vertical(&window, pos.y - grab_offset_y)
                    {
                        last_ratio = ratio;
                    }
                }
            }
            sleep(EDGE_DRAG_POLL).await;
        }
        let task = app.clone();
        let _ = app.run_on_main_thread(move || {
            task.state::<WindowState>().dragging_edge.store(false, SeqCst);
            let _ = config::save_edge_position_ratio(&task, last_ratio);
        });
    });
    Ok(())
}

#[tauri::command]
pub fn start_main_drag(window: WebviewWindow) -> Result<(), String> {
    if window.label() != "main" {
        return Err("该操作仅适用于主窗口".into());
    }
    let app = window.app_handle().clone();
    let state = app.state::<WindowState>();
    if state
        .dragging_main
        .compare_exchange(false, true, SeqCst, SeqCst)
        .is_err()
    {
        return Ok(());
    }
    let dragging_mini = state.layer.load(SeqCst) == LAYER_MINI;
    invalidate_blur(&app);
    if let Err(error) = window.start_dragging() {
        state.dragging_main.store(false, SeqCst);
        return Err(error.to_string());
    }
    tauri::async_runtime::spawn(async move {
        let deadline = Instant::now() + EDGE_DRAG_TIMEOUT;
        sleep(Duration::from_millis(40)).await;
        while win32_effects::left_button_down() && Instant::now() < deadline {
            sleep(Duration::from_millis(30)).await;
        }
        sleep(Duration::from_millis(80)).await;
        let task = app.clone();
        let _ = app.run_on_main_thread(move || {
            task.state::<WindowState>().dragging_main.store(false, SeqCst);
            invalidate_blur(&task);
            if let Some(rect) = win32_effects::window_rect(&window) {
                let pos = WindowPosition {
                    x: rect.left,
                    y: rect.top,
                };
                if dragging_mini {
                    let _ = config::save_mini_position(&task, pos);
                } else {
                    let _ = config::save_main_position(&task, pos);
                }
            }
        });
    });
    Ok(())
}

pub fn toggle_main(app: &AppHandle) -> Result<(), String> {
    if app.state::<WindowState>().layer.load(SeqCst) == LAYER_OVERLAY {
        dismiss_main_overlay(app.clone())
    } else {
        show_main_window(app.clone(), Some(false))
    }
}

pub fn toggle_mini(app: &AppHandle) -> Result<(), String> {
    if app.state::<WindowState>().layer.load(SeqCst) == LAYER_MINI {
        show_main_window(app.clone(), Some(false))
    } else {
        enter_mini_window(app.clone())
    }
}

pub fn open_settings(app: &AppHandle) -> Result<(), String> {
    show_main_window(app.clone(), Some(false))?;
    app.emit_to("main", "lumi://open-panel", "settings")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn enter_mini_window(app: AppHandle) -> Result<(), String> {
    let main = main_window(&app)?;
    let current = config::current(&app);
    let state = app.state::<WindowState>();
    invalidate_blur(&app);
    state.overlay_watch_generation.fetch_add(1, SeqCst);
    state.drag_over_main.store(false, SeqCst);
    emit_layer(&app, LAYER_MINI);
    win32_effects::position_mini(
        &main,
        current.mini_position,
        current.mini_always_on_top,
        false,
    )
    .map_err(|e| e.to_string())?;
    set_visible(&main, true)?;
    win32_effects::set_topmost(&main, current.mini_always_on_top, false)
        .map_err(|e| e.to_string())?;
    refresh_edge(&app, true)
}

#[tauri::command]
pub fn show_main_window(app: AppHandle, from_edge: Option<bool>) -> Result<(), String> {
    let main = main_window(&app)?;
    let current = config::current(&app);
    let from_edge = from_edge.unwrap_or(false);
    invalidate_blur(&app);

    let saved = if from_edge { None } else { current.main_position };
    win32_effects::position_main(&main, saved, true).map_err(|e| e.to_string())?;
    emit_layer(&app, LAYER_OVERLAY);

    // Must call Tauri `set_visible(&main, true)` (`window.show()`) so WebView2's
    // `ICoreWebView2Controller::put_IsVisible(TRUE)` is restored before bringing to foreground.
    set_visible(&main, true)?;
    win32_effects::bring_to_foreground_topmost(&main).map_err(|e| e.to_string())?;
    drop_target::sync(&main);
    drop_target::schedule_sync(&app, 280);

    if let Some(edge) = app.get_webview_window("edge") {
        let _ = set_visible(&edge, false);
    }

    let guard_app = app.clone();
    invalidate_blur(&app);
    watch_overlay_leave(&app, from_edge);
    tauri::async_runtime::spawn(async move {
        sleep(Duration::from_millis(220)).await;
        invalidate_blur(&guard_app);
    });
    Ok(())
}

#[tauri::command]
pub fn hide_main_window(app: AppHandle) -> Result<(), String> {
    dismiss_main_overlay(app)
}

pub fn dismiss_main_overlay_if_unlocked(app: AppHandle) -> Result<(), String> {
    if app.state::<WindowState>().main_locked.load(SeqCst) {
        return Ok(());
    }
    dismiss_main_overlay(app)
}

pub fn dismiss_main_overlay(app: AppHandle) -> Result<(), String> {
    let state = app.state::<WindowState>();
    if state.ignore_blur_lock.load(SeqCst) {
        return Ok(());
    }
    invalidate_blur(&app);
    state.overlay_watch_generation.fetch_add(1, SeqCst);
    state.drag_over_main.store(false, SeqCst);
    emit_layer(&app, LAYER_HIDDEN);
    set_visible(&main_window(&app)?, false)?;
    refresh_edge(&app, true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn main_locked_blocks_blur_dismiss_until_unlocked() {
        let state = WindowState::default();
        assert!(!state.blur_protected());
        assert!(state.blur_pending(0));

        state.main_locked.store(true, SeqCst);
        assert!(state.blur_protected());
        assert!(!state.blur_pending(0));

        state.main_locked.store(false, SeqCst);
        assert!(!state.blur_protected());
        assert!(state.blur_pending(0));
    }

    #[test]
    fn edge_trigger_only_shows_when_hidden_and_not_silenced_by_fullscreen() {
        assert!(should_show_edge(LAYER_HIDDEN, true, false));
        assert!(!should_show_edge(LAYER_HIDDEN, true, true));
        assert!(should_show_edge(LAYER_HIDDEN, false, true));
        assert!(!should_show_edge(LAYER_MINI, true, false));
        assert!(!should_show_edge(LAYER_MINI, false, false));
        assert!(!should_show_edge(LAYER_OVERLAY, false, false));
    }
}
