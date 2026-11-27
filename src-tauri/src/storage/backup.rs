use crate::{
    commands::{
        dialogs::native_dialog,
        todos::{self, TodoItem},
    },
    shortcut::{self, icon_extract, ShortcutItem, TargetType},
    storage::{config::write_json, db::Database},
};
use chrono::Local;
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::Read,
    path::Path,
};
use tauri::{AppHandle, Manager};

const FORMAT_VERSION: u8 = 1;
const MAX_BACKUP_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Backup {
    version: u8,
    exported_at: String,
    todos: Vec<TodoItem>,
    shortcuts: Vec<ShortcutItem>,
    #[serde(default)]
    icons: BTreeMap<String, String>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImportMode {
    Merge,
    Replace,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    todos_count: usize,
    shortcuts_count: usize,
}

fn prepare(db: &Database) -> Result<Backup, String> {
    let (todos, shortcuts) = db.query(|conn| Ok((todos::all(conn)?, shortcut::all(conn)?)))?;
    let icons = shortcuts
        .iter()
        .filter_map(|item| {
            let key = item.icon_cache_key.as_ref()?;
            Some((key.clone(), icon_extract::read(&db.root, key)?))
        })
        .collect();
    Ok(Backup {
        version: FORMAT_VERSION,
        exported_at: Local::now().to_rfc3339(),
        todos,
        shortcuts,
        icons,
    })
}

fn check_export_path(root: &Path, destination: &Path) -> Result<(), String> {
    if !destination
        .extension()
        .and_then(|extension| extension.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("json"))
    {
        return Err("备份文件必须使用 .json 扩展名".into());
    }
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let parent = destination
        .parent()
        .ok_or("备份目录不可用")?
        .canonicalize()
        .map_err(|e| e.to_string())?;
    if parent.starts_with(&root) && !parent.starts_with(root.join("backups")) {
        return Err("请选择 backups 目录或其他备份位置".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn export_backup_json(app: AppHandle) -> Result<Option<String>, String> {
    let root = app
        .try_state::<Database>()
        .ok_or("本地数据库初始化失败")?
        .root
        .clone();
    let directory = root.join("backups");
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    let name = format!("LumiDesk-{}.json", Local::now().format("%Y%m%d-%H%M%S"));
    let selected = native_dialog(app.clone(), move |dialog| {
        dialog
            .set_title("导出 LumiDesk 备份")
            .set_directory(directory)
            .set_file_name(name)
            .add_filter("JSON", &["json"])
            .blocking_save_file()
    })
    .await?;
    let Some(path) = selected else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        check_export_path(&root, &path)?;
        let db = app.try_state::<Database>().ok_or("本地数据库初始化失败")?;
        write_json(&path, &prepare(&db)?)?;
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn read(path: &Path) -> Result<Backup, String> {
    let mut bytes = Vec::new();
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(MAX_BACKUP_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() as u64 > MAX_BACKUP_BYTES {
        return Err("备份文件超过 64 MB".into());
    }
    serde_json::from_slice(&bytes).map_err(|_| "无法读取 LumiDesk JSON 备份，文件格式无效".into())
}

fn target_key(item: &ShortcutItem) -> String {
    if item.target_type == TargetType::Url {
        return item.target_path.clone();
    }
    item.target_path.to_lowercase()
}

fn restore(db: &Database, mut backup: Backup, mode: ImportMode) -> Result<ImportResult, String> {
    if backup.version != FORMAT_VERSION {
        return Err("暂不支持该备份版本".into());
    }
    let mut todo_ids = HashSet::new();
    for item in &backup.todos {
        todos::validate(item)?;
        if !todo_ids.insert(&item.id) {
            return Err("备份包含重复待办 ID".into());
        }
    }
    let mut shortcut_ids = HashSet::new();
    let mut keys = HashSet::new();
    for item in &backup.shortcuts {
        shortcut::validate_backup(item)?;
        if !shortcut_ids.insert(&item.id) {
            return Err("备份包含重复快捷项 ID".into());
        }
        if let Some(key) = &item.icon_cache_key {
            if key.len() != 64 || !key.bytes().all(|char| char.is_ascii_hexdigit()) {
                return Err("备份图标键无效".into());
            }
            keys.insert(key.as_str());
        }
    }
    for (key, icon) in &backup.icons {
        if keys.contains(key.as_str()) {
            icon_extract::restore(&db.root, key, icon)?;
        }
    }

    db.query(|conn| {
        let tx = conn.transaction()?;
        let mut result = ImportResult {
            todos_count: 0,
            shortcuts_count: 0,
        };
        let merging = matches!(mode, ImportMode::Merge);
        if !merging {
            tx.execute_batch("DELETE FROM todos; DELETE FROM shortcuts;")?;
        }
        for item in &backup.todos {
            result.todos_count += todos::insert(&tx, item, merging)?;
        }
        let current = shortcut::all(&tx)?;
        let mut ids: HashSet<String> = current.iter().map(|item| item.id.clone()).collect();
        let mut targets: HashSet<String> = current.iter().map(target_key).collect();
        let mut order = current
            .last()
            .map_or(0, |item| item.sort_order.saturating_add(1));
        backup.shortcuts.sort_by_key(|item| item.sort_order);
        for mut item in backup.shortcuts {
            if merging {
                if ids.contains(&item.id) || targets.contains(&target_key(&item)) {
                    continue;
                }
                ids.insert(item.id.clone());
                targets.insert(target_key(&item));
                item.sort_order = order;
                order = order.saturating_add(1);
            }
            result.shortcuts_count += shortcut::insert(&tx, &item)?;
        }
        tx.commit()?;
        Ok(result)
    })
}

#[tauri::command]
pub async fn import_backup_json(app: AppHandle, mode: ImportMode) -> Result<ImportResult, String> {
    let selected = native_dialog(app.clone(), |dialog| {
        dialog
            .set_title("导入 LumiDesk 备份")
            .add_filter("JSON", &["json"])
            .blocking_pick_file()
    })
    .await?;
    let Some(path) = selected else {
        return Ok(ImportResult {
            todos_count: 0,
            shortcuts_count: 0,
        });
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.try_state::<Database>().ok_or("本地数据库初始化失败")?;
        let result = restore(&db, read(&path)?, mode)?;
        todos::announce(&app);
        Ok(result)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn restore_is_atomic_and_merge_is_idempotent() {
        let db = Database::for_test();
        let input = r#"{
            "version":1,"exportedAt":"2026-11-26","todos":[{
            "id":"a","title":"看雪","tag":"冬","note":"甲\n乙","priority":2,"pinned":true,"dueDate":"2026-11-26",
            "dueTime":"17:30","isCompleted":true,"completedAt":5,"sortOrder":0,"createdAt":2,"updatedAt":5
            }],"shortcuts":[{"id":"b","name":"网页","targetPath":"https://example.org/","targetType":"url",
            "iconCacheKey":null,"sortOrder":0,"createdAt":2}]}"#;
        let first = restore(&db, serde_json::from_str(input).unwrap(), ImportMode::Merge).unwrap();
        assert_eq!((first.todos_count, first.shortcuts_count), (1, 1));
        let repeated =
            restore(&db, serde_json::from_str(input).unwrap(), ImportMode::Merge).unwrap();
        assert_eq!((repeated.todos_count, repeated.shortcuts_count), (0, 0));
        let bad = input.replace("https://example.org/", "javascript:alert(1)");
        assert!(restore(
            &db,
            serde_json::from_str(&bad).unwrap(),
            ImportMode::Replace
        )
        .is_err());
        let exported = prepare(&db).unwrap();
        assert_eq!(exported.todos[0].note.as_deref(), Some("甲\n乙"));
        assert_eq!(exported.shortcuts[0].name, "网页");
        let replacement = restore(&db, exported, ImportMode::Replace).unwrap();
        assert_eq!(
            (replacement.todos_count, replacement.shortcuts_count),
            (1, 1)
        );
    }
}
