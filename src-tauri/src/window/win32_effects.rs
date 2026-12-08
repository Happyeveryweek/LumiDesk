use crate::commands::config::WindowPosition;
use std::mem::{size_of, size_of_val};
use tauri::{PhysicalPosition, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use windows::core::Interface;
use windows::Win32::{
    Foundation::{HWND, POINT, RECT},
    Graphics::{
        Dwm::{
            DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
            DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND,
        },
        Gdi::{
            GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONEAREST,
            MONITOR_DEFAULTTOPRIMARY,
        },
    },
    System::Threading::{AttachThreadInput, GetCurrentThreadId},
    UI::{
        HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI},
        Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON},
        WindowsAndMessaging::{
            BringWindowToTop, GetCursorPos, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect,
            GetWindowThreadProcessId, SetForegroundWindow, SetWindowLongPtrW, SetWindowPos,
            ShowWindow, GWL_EXSTYLE, HWND_BOTTOM, HWND_NOTOPMOST, HWND_TOPMOST, SWP_NOACTIVATE,
            SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, SW_SHOW, WS_EX_TOOLWINDOW,
        },
    },
};

pub const SIDEBAR_WIDTH: f64 = 384.0;
pub const SIDEBAR_MAX_HEIGHT: f64 = 804.0;
pub const SIDEBAR_MIN_HEIGHT: f64 = 560.0;
pub const SIDEBAR_MARGIN_RIGHT: f64 = 0.0;
pub const SIDEBAR_MARGIN_VERTICAL: f64 = 12.0;

pub const MINI_WIDTH: f64 = 252.0;
pub const MINI_HEIGHT: f64 = 104.0;
pub const MINI_MARGIN: f64 = 16.0;

pub const EDGE_WIDTH: f64 = 14.0;
pub const EDGE_HEIGHT: f64 = 84.0;
pub const EDGE_MIN_RATIO: f64 = 0.12;
pub const EDGE_MAX_RATIO: f64 = 0.88;

pub fn apply(window: &WebviewWindow) {
    if let Ok(hwnd) = window.hwnd() {
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) | WS_EX_TOOLWINDOW.0 as isize;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style);
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                std::ptr::from_ref(&DWMWCP_DONOTROUND).cast(),
                size_of_val(&DWMWCP_DONOTROUND) as u32,
            );
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_BORDER_COLOR,
                std::ptr::from_ref(&DWMWA_COLOR_NONE).cast(),
                size_of_val(&DWMWA_COLOR_NONE) as u32,
            );
        }
    }
}

pub fn left_button_down() -> bool {
    unsafe { GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0 }
}

pub fn cursor_position() -> Option<POINT> {
    let mut point = POINT::default();
    unsafe { GetCursorPos(&mut point).ok()? };
    Some(point)
}

pub fn window_rect(window: &WebviewWindow) -> Option<RECT> {
    let hwnd = window.hwnd().ok()?;
    let mut rect = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut rect).ok()? };
    Some(rect)
}

pub fn cursor_in_window(window: &WebviewWindow, margin: i32) -> bool {
    let (Some(point), Some(rect)) = (cursor_position(), window_rect(window)) else {
        return false;
    };
    point.x >= rect.left - margin
        && point.x <= rect.right + margin
        && point.y >= rect.top - margin
        && point.y <= rect.bottom + margin
}

pub fn set_webview_memory_target(window: &WebviewWindow, visible: bool) {
    let target = if visible {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
    } else {
        COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
    };
    let _ = window.with_webview(move |webview| unsafe {
        if let Ok(view) = webview.controller().CoreWebView2() {
            if let Ok(view) = view.cast::<ICoreWebView2_19>() {
                let _ = view.SetMemoryUsageTargetLevel(target);
            }
        }
    });
}

/// Reliably shows and focuses a top-level overlay window above maximized/fullscreen apps
/// even when triggered via global hotkey, tray click, or an unfocused edge strip.
pub fn bring_to_foreground_topmost(window: &WebviewWindow) -> tauri::Result<()> {
    let hwnd = window.hwnd()?;
    unsafe {
        let fg = GetForegroundWindow();
        let current_tid = GetCurrentThreadId();
        let fg_tid = if !fg.is_invalid() {
            GetWindowThreadProcessId(fg, None)
        } else {
            0
        };
        let attached = fg_tid != 0
            && fg_tid != current_tid
            && AttachThreadInput(current_tid, fg_tid, true).as_bool();

        let _ = ShowWindow(hwnd, SW_SHOW);
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW,
        );
        let _ = BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);

        if attached {
            let _ = AttachThreadInput(current_tid, fg_tid, false);
        }
    }
    let _ = window.set_focus();
    Ok(())
}

fn apply_zorder_hwnd(hwnd: HWND, topmost: bool, sink_on_unpin: bool) {
    unsafe {
        let insert_after = if topmost {
            HWND_TOPMOST
        } else {
            HWND_NOTOPMOST
        };
        let _ = SetWindowPos(
            hwnd,
            Some(insert_after),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
        if !topmost && sink_on_unpin {
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_BOTTOM),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    }
}

pub fn set_topmost(window: &WebviewWindow, topmost: bool, sink_on_unpin: bool) -> tauri::Result<()> {
    let hwnd = window.hwnd()?;
    apply_zorder_hwnd(hwnd, topmost, sink_on_unpin);
    Ok(())
}

fn work_area_from_point(point: POINT, nearest: bool) -> Option<(RECT, f64)> {
    let mut info = MONITORINFO {
        cbSize: size_of::<MONITORINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        let flags = if nearest {
            MONITOR_DEFAULTTONEAREST
        } else {
            MONITOR_DEFAULTTOPRIMARY
        };
        let monitor = MonitorFromPoint(point, flags);
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return None;
        }
        let (mut x, mut y) = (96, 96);
        let _ = GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut x, &mut y);
        Some((info.rcWork, f64::from(x) / 96.0))
    }
}

pub fn primary_work_area() -> Option<(RECT, f64)> {
    work_area_from_point(POINT::default(), false)
}

fn work_area(cursor: bool) -> Option<(RECT, f64)> {
    if cursor {
        let point = cursor_position()?;
        work_area_from_point(point, true)
    } else {
        primary_work_area()
    }
}

pub fn position_main(
    window: &WebviewWindow,
    saved: Option<WindowPosition>,
    cursor: bool,
) -> tauri::Result<()> {
    let Some((area, scale)) = (if let Some(saved) = saved {
        let point = POINT {
            x: saved.x + 192,
            y: saved.y + 300,
        };
        work_area_from_point(point, true)
    } else {
        work_area(cursor)
    }) else {
        return window.center();
    };
    let (x, y, width, height) = sidebar_rect(area, scale, saved);
    let hwnd = window.hwnd()?;
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            x,
            y,
            width,
            height,
            SWP_NOACTIVATE,
        );
    }
    Ok(())
}

pub fn position_mini(
    window: &WebviewWindow,
    saved: Option<WindowPosition>,
    topmost: bool,
    sink_on_unpin: bool,
) -> tauri::Result<()> {
    let Some((area, scale)) = (if let Some(saved) = saved {
        let point = POINT {
            x: saved.x + 120,
            y: saved.y + 50,
        };
        work_area_from_point(point, true)
    } else {
        primary_work_area()
    }) else {
        return Ok(());
    };
    let (x, y, width, height) = mini_rect(area, scale, saved);
    let hwnd = window.hwnd()?;
    let insert_after = if topmost {
        HWND_TOPMOST
    } else {
        HWND_NOTOPMOST
    };
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(insert_after),
            x,
            y,
            width,
            height,
            SWP_NOACTIVATE,
        );
        if !topmost && sink_on_unpin {
            let _ = SetWindowPos(
                hwnd,
                Some(HWND_BOTTOM),
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
            );
        }
    }
    Ok(())
}

pub fn position_edge(window: &WebviewWindow, ratio: f64) -> tauri::Result<()> {
    let Some((area, scale)) = primary_work_area() else {
        return Ok(());
    };
    let (x, y, width, height) = edge_rect(area, scale, ratio);
    let hwnd = window.hwnd()?;
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            x,
            y,
            width,
            height,
            SWP_NOACTIVATE,
        );
    }
    Ok(())
}

pub fn move_edge_vertical(window: &WebviewWindow, desired_y: i32) -> tauri::Result<f64> {
    let Some((area, scale)) = primary_work_area() else {
        return Ok(0.5);
    };
    let (min_y, max_y, width, height) = edge_vertical_bounds(area, scale);
    let clamped_y = desired_y.clamp(min_y, max_y);
    let x = area.right - width;
    let hwnd = window.hwnd()?;
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            x,
            clamped_y,
            width,
            height,
            SWP_NOACTIVATE,
        );
    }
    Ok(edge_ratio_from_y(area, scale, clamped_y))
}

fn clamp_in_area(area: RECT, width: i32, height: i32, x: i32, y: i32) -> PhysicalPosition<i32> {
    let max_x = (area.right - width).max(area.left);
    let max_y = (area.bottom - height).max(area.top);
    PhysicalPosition::new(x.clamp(area.left, max_x), y.clamp(area.top, max_y))
}

fn sidebar_rect(area: RECT, scale: f64, saved: Option<WindowPosition>) -> (i32, i32, i32, i32) {
    let width = (SIDEBAR_WIDTH * scale).round() as i32;
    let v_margin = (SIDEBAR_MARGIN_VERTICAL * scale).round() as i32;
    let r_margin = (SIDEBAR_MARGIN_RIGHT * scale).round() as i32;
    let work_h = (area.bottom - area.top).max(1);
    let max_h = (SIDEBAR_MAX_HEIGHT * scale).round() as i32;
    let min_h = (SIDEBAR_MIN_HEIGHT * scale).round() as i32;
    let available_h = (work_h - v_margin * 2).max(min_h.min(work_h));
    let height = available_h.min(max_h);
    let pos = if let Some(saved) = saved {
        clamp_in_area(area, width, height, saved.x, saved.y)
    } else {
        let x = (area.right - r_margin - width).max(area.left);
        let y = area.top + ((work_h - height) / 2).max(0);
        PhysicalPosition::new(x, y)
    };
    (pos.x, pos.y, width, height)
}

fn mini_rect(area: RECT, scale: f64, saved: Option<WindowPosition>) -> (i32, i32, i32, i32) {
    let width = (MINI_WIDTH * scale).round() as i32;
    let height = (MINI_HEIGHT * scale).round() as i32;
    let margin = (MINI_MARGIN * scale).round() as i32;
    let pos = if let Some(saved) = saved {
        clamp_in_area(area, width, height, saved.x, saved.y)
    } else {
        let x = (area.right - margin - width).max(area.left);
        let y = area.top + margin;
        PhysicalPosition::new(x, y)
    };
    (pos.x, pos.y, width, height)
}

fn edge_vertical_bounds(area: RECT, scale: f64) -> (i32, i32, i32, i32) {
    let width = (EDGE_WIDTH * scale).round() as i32;
    let height = (EDGE_HEIGHT * scale).round() as i32;
    let span = (area.bottom - area.top - height).max(0);
    let min_y = area.top + (span as f64 * EDGE_MIN_RATIO).round() as i32;
    let max_y = (area.top + (span as f64 * EDGE_MAX_RATIO).round() as i32).max(min_y);
    (min_y, max_y, width, height)
}

fn edge_rect(area: RECT, scale: f64, ratio: f64) -> (i32, i32, i32, i32) {
    let (min_y, max_y, width, height) = edge_vertical_bounds(area, scale);
    let ratio = if ratio.is_finite() {
        ratio.clamp(EDGE_MIN_RATIO, EDGE_MAX_RATIO)
    } else {
        0.5
    };
    let t = (ratio - EDGE_MIN_RATIO) / (EDGE_MAX_RATIO - EDGE_MIN_RATIO);
    let y = min_y + ((max_y - min_y) as f64 * t).round() as i32;
    let x = area.right - width;
    (x, y, width, height)
}

fn edge_ratio_from_y(area: RECT, scale: f64, y: i32) -> f64 {
    let (min_y, max_y, _, _) = edge_vertical_bounds(area, scale);
    if max_y <= min_y {
        return 0.5;
    }
    let t = ((y - min_y) as f64 / (max_y - min_y) as f64).clamp(0.0, 1.0);
    (EDGE_MIN_RATIO + t * (EDGE_MAX_RATIO - EDGE_MIN_RATIO)).clamp(EDGE_MIN_RATIO, EDGE_MAX_RATIO)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn docks_sidebar_on_right_with_adaptive_height() {
        let area = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
        };
        assert_eq!(sidebar_rect(area, 1.0, None), (1536, 114, 384, 804));
        let (x, y, w, h) = sidebar_rect(area, 1.5, None);
        assert_eq!(w, 576);
        assert_eq!(x, 1920 - 576);
        assert!(y >= 0 && y + h <= 1032);
    }

    #[test]
    fn positions_mini_widget_at_top_right_and_clamps_saved_coords() {
        let area = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
        };
        assert_eq!(mini_rect(area, 1.0, None), (1652, 16, 252, 104));
        assert_eq!(
            mini_rect(area, 1.0, Some(WindowPosition { x: 2500, y: 1200 })),
            (1668, 928, 252, 104)
        );
    }

    #[test]
    fn clamps_saved_main_position_inside_work_area() {
        let area = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
        };
        assert_eq!(
            clamp_in_area(area, 384, 804, -200, 900),
            PhysicalPosition::new(0, 228)
        );
        assert_eq!(
            clamp_in_area(area, 384, 804, 1800, 120),
            PhysicalPosition::new(1536, 120)
        );
    }

    #[test]
    fn computes_right_edge_trigger_bounds_and_ratios() {
        let area = RECT {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1032,
        };
        let (x, y_mid, w, h) = edge_rect(area, 1.0, 0.5);
        assert_eq!((x, w, h), (1906, 14, 84));
        assert!((y_mid - 474).abs() <= 2);
        let (_, y_top, _, _) = edge_rect(area, 1.0, 0.0);
        let (_, y_bot, _, _) = edge_rect(area, 1.0, 1.0);
        assert!((edge_ratio_from_y(area, 1.0, y_top) - EDGE_MIN_RATIO).abs() < 0.01);
        assert!((edge_ratio_from_y(area, 1.0, y_bot) - EDGE_MAX_RATIO).abs() < 0.01);
    }

    #[test]
    fn toggling_topmost_updates_ws_ex_topmost_without_clearing_toolwindow() {
        use windows::core::w;
        use windows::Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, WS_EX_TOPMOST, WS_POPUP,
        };
        unsafe {
            let hwnd = CreateWindowExW(
                WS_EX_TOOLWINDOW,
                w!("STATIC"),
                w!("LumiDeskZOrderTest"),
                WS_POPUP,
                0,
                0,
                16,
                16,
                None,
                None,
                None,
                None,
            )
            .expect("create temporary win32 window");

            apply_zorder_hwnd(hwnd, true, false);
            let ex_pinned = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            assert_ne!(ex_pinned & WS_EX_TOPMOST.0, 0);
            assert_ne!(ex_pinned & WS_EX_TOOLWINDOW.0, 0);

            apply_zorder_hwnd(hwnd, false, true);
            let ex_unpinned = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            assert_eq!(ex_unpinned & WS_EX_TOPMOST.0, 0);
            assert_ne!(ex_unpinned & WS_EX_TOOLWINDOW.0, 0);

            let _ = DestroyWindow(hwnd);
        }
    }
}
