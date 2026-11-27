use crate::{
    shortcut::{self, PickedTarget, TargetType},
    storage::db::Database,
    window::manager::{main_window, DialogBlurGuard},
};
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

pub async fn native_dialog<T: Send + 'static>(
    app: AppHandle,
    pick: impl FnOnce(FileDialogBuilder<Wry>) -> Option<T> + Send + 'static,
) -> Result<Option<T>, String> {
    let guard = DialogBlurGuard::begin(&app)?;
    let main = main_window(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let selected = pick(app.dialog().file().set_parent(&main));
        drop(guard);
        selected
    })
    .await
    .map_err(|e| e.to_string())
}

async fn pick(app: AppHandle, folder: bool) -> Result<Option<PickedTarget>, String> {
    let root = app
        .try_state::<Database>()
        .ok_or("本地数据库初始化失败")?
        .root
        .clone();
    let selection = native_dialog(app, move |dialog| {
        if folder {
            dialog.blocking_pick_folder()
        } else {
            dialog.blocking_pick_file()
        }
    })
    .await?;
    let Some(path) = selection else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    let kind = if folder {
        TargetType::Folder
    } else {
        TargetType::App
    };
    tauri::async_runtime::spawn_blocking(move || {
        shortcut::picked_target(&root, &path, kind).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn pick_local_file(app: AppHandle) -> Result<Option<PickedTarget>, String> {
    pick(app, false).await
}

#[tauri::command]
pub async fn pick_local_folder(app: AppHandle) -> Result<Option<PickedTarget>, String> {
    pick(app, true).await
}
