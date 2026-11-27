use tauri::WebviewWindow;
use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::*,
    },
};

const DESKTOP_SUBCLASS: usize = 1;

unsafe extern "system" fn on_desktop_position(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    id: usize,
    _: usize,
) -> LRESULT {
    unsafe {
        match msg {
            WM_WINDOWPOSCHANGING if lparam.0 != 0 => {
                let position = &mut *(lparam.0 as *mut WINDOWPOS);
                position.hwndInsertAfter = HWND_BOTTOM;
                position.flags &= !SWP_NOZORDER;
            }
            WM_NCDESTROY => {
                let _ = RemoveWindowSubclass(hwnd, Some(on_desktop_position), id);
            }
            _ => {}
        }
        DefSubclassProc(hwnd, msg, wparam, lparam)
    }
}

/// Pins the sidebar strictly below all normal windows (`HWND_BOTTOM`) while keeping it
/// above `SHELLDLL_DefView` so every button, input, and drag target remains 100% interactive.
pub fn attach(window: &WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    unsafe {
        let _ = RemoveWindowSubclass(hwnd, Some(on_desktop_position), DESKTOP_SUBCLASS);
        if !SetWindowSubclass(hwnd, Some(on_desktop_position), DESKTOP_SUBCLASS, 0).as_bool() {
            return Err("无法启用桌面沉底保护".into());
        }
        SetWindowPos(
            hwnd,
            Some(HWND_BOTTOM),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        )
        .map_err(|e| e.to_string())
    }
}

pub fn detach(window: &WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    unsafe {
        let _ = RemoveWindowSubclass(hwnd, Some(on_desktop_position), DESKTOP_SUBCLASS);
        SetWindowPos(
            hwnd,
            None,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
        )
        .map_err(|e| e.to_string())
    }
}
