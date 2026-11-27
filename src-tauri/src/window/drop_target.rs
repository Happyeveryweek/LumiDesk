use super::manager;
use std::{
    cell::{Cell, RefCell},
    ffi::OsString,
    os::windows::ffi::OsStringExt,
    path::PathBuf,
    ptr,
    time::Duration,
};
use tauri::{AppHandle, Manager, WebviewWindow};
use webview2_com::NavigationCompletedEventHandler;
use windows::Win32::{
    Foundation::{HWND, LPARAM, POINTL},
    System::{
        Com::{CoTaskMemFree, IDataObject, DVASPECT_CONTENT, FORMATETC, TYMED_HGLOBAL},
        Ole::{
            IDropTarget, IDropTarget_Impl, RegisterDragDrop, ReleaseStgMedium, CF_HDROP,
            DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_NONE,
        },
        SystemServices::MODIFIERKEYS_FLAGS,
    },
    UI::{
        Shell::{
            DragQueryFileW, HDROP, IShellItemArray, SHCreateShellItemArrayFromDataObject,
            SIGDN_FILESYSPATH,
        },
        WindowsAndMessaging::{EnumChildWindows, GetPropW, IsWindow},
    },
};
use windows_core::{implement, w, Ref, BOOL};

thread_local! {
    /// Holds live COM drop targets registered on WebView2 child HWNDs created after `wry`'s
    /// initial one-shot injection (e.g., Chromium's recreated `Chrome_RenderWidgetHostHWND`
    /// after cross-origin navigation from `about:blank` to `http://tauri.localhost`).
    static REGISTERED_TARGETS: RefCell<Vec<(HWND, IDropTarget)>> = const { RefCell::new(Vec::new()) };
}

#[implement(IDropTarget)]
struct LumiDropTarget {
    app: AppHandle,
    enter_valid: Cell<bool>,
    cursor_effect: Cell<DROPEFFECT>,
}

impl LumiDropTarget {
    fn new(app: AppHandle) -> Self {
        Self {
            app,
            enter_valid: Cell::new(false),
            cursor_effect: Cell::new(DROPEFFECT_NONE),
        }
    }

    unsafe fn extract_paths(data_obj: &Ref<'_, IDataObject>) -> Vec<PathBuf> {
        let Some(data_obj) = data_obj.as_ref() else {
            return Vec::new();
        };
        let mut paths = Vec::new();
        let drop_format = FORMATETC {
            cfFormat: CF_HDROP.0,
            ptd: ptr::null_mut(),
            dwAspect: DVASPECT_CONTENT.0,
            lindex: -1,
            tymed: TYMED_HGLOBAL.0 as u32,
        };
        if let Ok(mut medium) = data_obj.GetData(&drop_format) {
            let hdrop = HDROP(medium.u.hGlobal.0 as _);
            let count = DragQueryFileW(hdrop, 0xFFFF_FFFF, None);
            for i in 0..count {
                let len = DragQueryFileW(hdrop, i, None) as usize;
                if len == 0 {
                    continue;
                }
                let mut buf = vec![0u16; len + 1];
                DragQueryFileW(hdrop, i, Some(&mut buf));
                paths.push(PathBuf::from(OsString::from_wide(&buf[..len])));
            }
            ReleaseStgMedium(&mut medium);
            if !paths.is_empty() {
                return paths;
            }
        }
        if let Ok(items) = SHCreateShellItemArrayFromDataObject::<_, IShellItemArray>(data_obj) {
            let count = items.GetCount().unwrap_or(0);
            for i in 0..count {
                let Ok(item) = items.GetItemAt(i) else {
                    continue;
                };
                let Ok(name) = item.GetDisplayName(SIGDN_FILESYSPATH) else {
                    continue;
                };
                paths.push(PathBuf::from(OsString::from_wide(name.as_wide())));
                CoTaskMemFree(Some(name.0.cast()));
            }
        }
        paths
    }
}

#[allow(non_snake_case)]
impl IDropTarget_Impl for LumiDropTarget_Impl {
    fn DragEnter(
        &self,
        pDataObj: Ref<'_, IDataObject>,
        _grfKeyState: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        pdwEffect: *mut DROPEFFECT,
    ) -> windows_core::Result<()> {
        let paths = unsafe { LumiDropTarget::extract_paths(&pDataObj) };
        let valid = !paths.is_empty();
        self.enter_valid.set(valid);
        let effect = if valid {
            manager::handle_drag_over(&self.app);
            DROPEFFECT_COPY
        } else {
            DROPEFFECT_NONE
        };
        self.cursor_effect.set(effect);
        if !pdwEffect.is_null() {
            unsafe { *pdwEffect = effect };
        }
        Ok(())
    }

    fn DragOver(
        &self,
        _grfKeyState: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        pdwEffect: *mut DROPEFFECT,
    ) -> windows_core::Result<()> {
        if self.enter_valid.get() {
            manager::handle_drag_over(&self.app);
        }
        if !pdwEffect.is_null() {
            unsafe { *pdwEffect = self.cursor_effect.get() };
        }
        Ok(())
    }

    fn DragLeave(&self) -> windows_core::Result<()> {
        if self.enter_valid.replace(false) {
            manager::handle_drag_leave(&self.app);
        }
        self.cursor_effect.set(DROPEFFECT_NONE);
        Ok(())
    }

    fn Drop(
        &self,
        pDataObj: Ref<'_, IDataObject>,
        _grfKeyState: MODIFIERKEYS_FLAGS,
        _pt: &POINTL,
        pdwEffect: *mut DROPEFFECT,
    ) -> windows_core::Result<()> {
        let was_valid = self.enter_valid.replace(false);
        self.cursor_effect.set(DROPEFFECT_NONE);
        if was_valid {
            let paths = unsafe { LumiDropTarget::extract_paths(&pDataObj) };
            if !pdwEffect.is_null() {
                unsafe {
                    *pdwEffect = if paths.is_empty() {
                        DROPEFFECT_NONE
                    } else {
                        DROPEFFECT_COPY
                    };
                }
            }
            if !paths.is_empty() {
                manager::handle_drag_drop(&self.app, paths);
            } else {
                manager::handle_drag_leave(&self.app);
            }
        } else if !pdwEffect.is_null() {
            unsafe { *pdwEffect = DROPEFFECT_NONE };
        }
        Ok(())
    }
}

/// Ensures every descendant HWND of `window` (in particular Chromium's dynamically recreated
/// `Chrome_RenderWidgetHostHWND` and `Chrome_WidgetWin_1`) has a valid OLE `IDropTarget`.
pub fn sync(window: &WebviewWindow) {
    let Ok(root) = window.hwnd() else {
        return;
    };
    let mut children = Vec::<HWND>::new();
    unsafe extern "system" fn collect(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let list = &mut *(lparam.0 as *mut Vec<HWND>);
        list.push(hwnd);
        BOOL(1)
    }
    let _ = unsafe {
        EnumChildWindows(
            Some(root),
            Some(collect),
            LPARAM(ptr::from_mut(&mut children) as isize),
        )
    };

    let app = window.app_handle().clone();
    REGISTERED_TARGETS.with(|slot| {
        let mut list = slot.borrow_mut();
        list.retain(|(hwnd, _)| unsafe { IsWindow(Some(*hwnd)).as_bool() });
        for hwnd in children {
            let prop = unsafe { GetPropW(hwnd, w!("OleDropTargetInterface")) };
            if !prop.is_invalid() {
                continue;
            }
            let target: IDropTarget = LumiDropTarget::new(app.clone()).into();
            if unsafe { RegisterDragDrop(hwnd, &target) }.is_ok() {
                list.push((hwnd, target));
            }
        }
    });
}

/// Hooks WebView2 `NavigationCompleted` so recreated Chromium render widgets automatically
/// receive our OLE drop target, and runs initial + deferred syncs.
pub fn attach(window: &WebviewWindow) {
    sync(window);
    let app = window.app_handle().clone();
    let label = window.label().to_owned();
    let _ = window.with_webview(move |webview| unsafe {
        let Ok(core) = webview.controller().CoreWebView2() else {
            return;
        };
        let mut token = 0i64;
        let handler = NavigationCompletedEventHandler::create(Box::new(move |_, _| {
            if let Some(win) = app.get_webview_window(&label) {
                sync(&win);
            }
            Ok(())
        }));
        let _ = core.add_NavigationCompleted(&handler, &mut token);
    });
    schedule_sync(window.app_handle(), 600);
    schedule_sync(window.app_handle(), 1600);
}

pub fn schedule_sync(app: &AppHandle, delay_ms: u64) {
    let task = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
        let inner = task.clone();
        let _ = task.run_on_main_thread(move || {
            if let Some(main) = inner.get_webview_window("main") {
                sync(&main);
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use tauri::{WebviewUrl, WebviewWindowBuilder};
    use uuid::Uuid;
    use windows::Win32::UI::WindowsAndMessaging::GetClassNameW;

    #[test]
    #[ignore = "spawns a live WebView2 window via App::run (which terminates the test process)"]
    fn attaches_ole_drop_target_to_recreated_webview2_render_widget() {
        let data_dir = std::env::temp_dir().join(format!("lumidesk-drop-test-{}", Uuid::new_v4()));
        let data_dir_clone = data_dir.clone();

        let mut context = tauri::generate_context!();
        context.config_mut().app.windows.clear();
        let app = tauri::Builder::default()
            .any_thread()
            .manage(super::super::manager::WindowState::default())
            .setup(move |app| {
                let win = WebviewWindowBuilder::new(
                    app,
                    "drop_probe",
                    WebviewUrl::App("index.html".into()),
                )
                .data_directory(data_dir_clone)
                .inner_size(384.0, 600.0)
                .decorations(false)
                .transparent(true)
                .visible(false)
                .focused(false)
                .build()?;

                attach(&win);
                let handle = app.handle().clone();
                let cleanup_dir = data_dir.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(400));
                    let h1 = handle.clone();
                    let _ = handle.run_on_main_thread(move || {
                        if let Some(w) = h1.get_webview_window("drop_probe") {
                            let _ = w.show();
                            sync(&w);
                        }
                    });
                    std::thread::sleep(Duration::from_millis(1200));
                    let h2 = handle.clone();
                    let _ = handle.run_on_main_thread(move || {
                        let w = h2
                            .get_webview_window("drop_probe")
                            .expect("drop_probe window missing");
                        sync(&w);
                        let root = w.hwnd().expect("drop_probe hwnd");
                        let mut results = Vec::<(String, bool)>::new();
                        unsafe extern "system" fn inspect(hwnd: HWND, lparam: LPARAM) -> BOOL {
                            let out = &mut *(lparam.0 as *mut Vec<(String, bool)>);
                            let mut cls = [0u16; 128];
                            let len = GetClassNameW(hwnd, &mut cls) as usize;
                            let name = String::from_utf16_lossy(&cls[..len]);
                            let has_drop =
                                !GetPropW(hwnd, w!("OleDropTargetInterface")).is_invalid();
                            out.push((name, has_drop));
                            BOOL(1)
                        }
                        let _ = unsafe {
                            EnumChildWindows(
                                Some(root),
                                Some(inspect),
                                LPARAM(ptr::from_mut(&mut results) as isize),
                            )
                        };
                        let render_ok = results
                            .iter()
                            .any(|(cls, ok)| cls == "Chrome_RenderWidgetHostHWND" && *ok);
                        let all_ok = !results.is_empty() && results.iter().all(|(_, ok)| *ok);
                        println!("DROP_TARGET_VERIFIED render_ok={render_ok} all_ok={all_ok} children={results:?}");
                        let _ = std::fs::remove_dir_all(&cleanup_dir);
                        if render_ok && all_ok {
                            h2.exit(0);
                        } else {
                            h2.exit(1);
                        }
                    });
                });
                Ok(())
            })
            .build(context)
            .expect("build tauri app for drop target test");
        app.run(|_, _| {});
    }
}
