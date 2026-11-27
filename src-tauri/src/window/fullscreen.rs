use windows::Win32::{
    Foundation::RECT,
    Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONULL},
    UI::{
        Shell::{
            SHQueryUserNotificationState, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
        },
        WindowsAndMessaging::{
            GetDesktopWindow, GetForegroundWindow, GetShellWindow, GetWindowRect,
            GetWindowThreadProcessId, IsZoomed,
        },
    },
};

/// Returns true only for genuine fullscreen games/videos or presentation mode.
/// Intentionally excludes `QUNS_BUSY` so Windows Focus Assist / normal maximized apps
/// never hide the right-edge trigger strip.
pub fn active() -> bool {
    unsafe {
        if matches!(
            SHQueryUserNotificationState(),
            Ok(QUNS_PRESENTATION_MODE | QUNS_RUNNING_D3D_FULL_SCREEN)
        ) {
            return true;
        }
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid()
            || hwnd == GetShellWindow()
            || hwnd == GetDesktopWindow()
            || IsZoomed(hwnd).as_bool()
        {
            return false;
        }
        let mut pid = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return false;
        }
        let mut bounds = RECT::default();
        let mut info = MONITORINFO {
            cbSize: size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if GetWindowRect(hwnd, &mut bounds).is_err()
            || !GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONULL), &mut info).as_bool()
        {
            return false;
        }
        let screen = info.rcMonitor;
        bounds.left <= screen.left
            && bounds.right >= screen.right
            && bounds.top <= screen.top
            && bounds.bottom >= screen.bottom
    }
}
