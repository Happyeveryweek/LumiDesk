pub(crate) mod icon_extract;

use crate::{storage::db::Database, window::manager};
use chrono::Utc;
use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    ffi::OsStr,
    os::windows::ffi::OsStrExt,
    path::{Component, Path, PathBuf, Prefix},
};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;
use windows::{
    core::{w, Interface, PCWSTR},
    Win32::{
        Foundation::{LocalFree, HLOCAL, RPC_E_CHANGED_MODE},
        System::Com::{
            CoCreateInstance, CoInitializeEx, CoUninitialize, IPersistFile, CLSCTX_INPROC_SERVER,
            COINIT_APARTMENTTHREADED, STGM_READ,
        },
        UI::{
            Shell::{
                CommandLineToArgvW, FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads,
                FOLDERID_Screenshots, IShellLinkW, SHGetKnownFolderPath, ShellExecuteW, ShellLink,
                KF_FLAG_DEFAULT,
            },
            WindowsAndMessaging::SW_SHOWNORMAL,
        },
    },
};

const COLUMNS: &str = "id,name,target_path,target_type,icon_cache_key,sort_order,created_at";

#[derive(Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum TargetType {
    App,
    Folder,
    Url,
}

impl TargetType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::App => "app",
            Self::Folder => "folder",
            Self::Url => "url",
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutItem {
    pub id: String,
    pub name: String,
    pub target_path: String,
    pub target_type: TargetType,
    pub icon_cache_key: Option<String>,
    #[serde(default, skip_deserializing, skip_serializing_if = "Option::is_none")]
    pub icon_data_url: Option<String>,
    pub sort_order: i64,
    pub created_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateShortcutInput {
    pub name: String,
    pub target_path: String,
    pub target_type: TargetType,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PickedTarget {
    pub name: String,
    pub target_path: String,
    pub target_type: TargetType,
    pub icon_data_url: Option<String>,
}

fn item(row: &Row<'_>) -> rusqlite::Result<ShortcutItem> {
    let raw: String = row.get(3)?;
    let target_type = match raw.as_str() {
        "app" => TargetType::App,
        "folder" => TargetType::Folder,
        "url" => TargetType::Url,
        _ => return Err(rusqlite::Error::InvalidQuery),
    };
    Ok(ShortcutItem {
        id: row.get(0)?,
        name: row.get(1)?,
        target_path: row.get(2)?,
        target_type,
        icon_cache_key: row.get(4)?,
        icon_data_url: None,
        sort_order: row.get(5)?,
        created_at: row.get(6)?,
    })
}

pub fn all(conn: &Connection) -> rusqlite::Result<Vec<ShortcutItem>> {
    let mut statement = conn.prepare(&format!(
        "SELECT {COLUMNS} FROM shortcuts ORDER BY sort_order, created_at, id"
    ))?;
    let rows = statement.query_map([], item)?;
    rows.collect()
}

pub fn insert(conn: &Connection, item: &ShortcutItem) -> rusqlite::Result<usize> {
    conn.execute(
        &format!("INSERT INTO shortcuts ({COLUMNS}) VALUES (?1,?2,?3,?4,?5,?6,?7)"),
        params![
            item.id,
            item.name,
            item.target_path,
            item.target_type.as_str(),
            item.icon_cache_key,
            item.sort_order,
            item.created_at
        ],
    )
}

fn read(conn: &Connection, id: &str) -> rusqlite::Result<ShortcutItem> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM shortcuts WHERE id=?1"),
        [id],
        item,
    )
}

fn validate_name(name: &str) -> Result<(), String> {
    if name.trim().is_empty() || name.chars().count() > 120 {
        return Err("快捷项名称须为 1–120 字".into());
    }
    Ok(())
}

pub fn valid_url(input: &str) -> Result<String, String> {
    if input.len() > 4096
        || input.chars().any(char::is_control)
        || !(input.starts_with("http://") || input.starts_with("https://"))
    {
        return Err("请输入有效的 HTTP 或 HTTPS 网址".into());
    }
    let url = reqwest::Url::parse(input).map_err(|_| "网址格式无效")?;
    if url.host().is_none() || !url.username().is_empty() || url.password().is_some() {
        return Err("网址须包含主机地址，且不可带凭据".into());
    }
    Ok(url.to_string())
}

fn validate_path(path: &Path) -> Result<(), String> {
    let mut parts = path.components();
    if !path.is_absolute()
        || !matches!(parts.next(), Some(Component::Prefix(prefix)) if matches!(prefix.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)))
    {
        return Err("请选择 Windows 本地磁盘上的文件或文件夹".into());
    }
    if parts.any(|part| matches!(part, Component::Normal(component) if component.to_string_lossy().contains([':', '\0']))) {
        return Err("文件路径包含无效字符".into());
    }
    Ok(())
}

fn local(path: &Path, target_type: TargetType) -> Result<PathBuf, String> {
    validate_path(path)?;
    let path = path
        .canonicalize()
        .map_err(|_| "所选文件或文件夹已不存在或无法读取")?;
    validate_path(&path)?;
    let metadata = path.metadata().map_err(|_| "无法读取本地目标")?;
    if (target_type == TargetType::Folder && !metadata.is_dir())
        || (target_type == TargetType::App && !metadata.is_file())
    {
        return Err("所选目标与快捷项类型不符".into());
    }
    Ok(path)
}

fn path_text(path: &Path) -> Result<String, String> {
    let text = path.to_str().ok_or("路径编码无效")?;
    Ok(text.strip_prefix(r"\\?\").unwrap_or(text).to_owned())
}

pub fn validate_backup(item: &ShortcutItem) -> Result<(), String> {
    if item.id.is_empty() || item.id.len() > 128 {
        return Err("快捷项 ID 无效".into());
    }
    validate_name(&item.name)?;
    if item.target_type == TargetType::Url {
        valid_url(&item.target_path)?;
    } else {
        validate_path(Path::new(&item.target_path))?;
    }
    Ok(())
}

pub fn with_icon(root: &Path, mut item: ShortcutItem) -> ShortcutItem {
    item.icon_data_url = item
        .icon_cache_key
        .as_deref()
        .and_then(|key| icon_extract::read(root, key));
    item
}

fn parse_internet_shortcut(path: &Path) -> Result<String, String> {
    let bytes = std::fs::read(path).map_err(|_| "无法读取网页快捷方式")?;
    if bytes.len() > 16 * 1024 {
        return Err("网页快捷方式文件过大".into());
    }
    let text = String::from_utf8_lossy(&bytes);
    let mut in_section = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            in_section = trimmed.eq_ignore_ascii_case("[InternetShortcut]");
            continue;
        }
        if in_section {
            if let Some((key, value)) = trimmed.split_once('=') {
                if key.trim().eq_ignore_ascii_case("url") {
                    return valid_url(value.trim());
                }
            }
        }
    }
    Err("该网页快捷方式未包含有效的 HTTP 或 HTTPS 网址".into())
}

pub fn picked_target(
    root: &Path,
    path: &Path,
    target_type: TargetType,
) -> Result<PickedTarget, String> {
    let canonical = local(path, target_type)?;
    let name = if target_type == TargetType::Folder {
        path.file_name()
    } else {
        path.file_stem()
    };
    let name = name
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or(path_text(&canonical)?);
    if target_type == TargetType::App && extension(&canonical) == "url" {
        let url = parse_internet_shortcut(&canonical)?;
        return Ok(PickedTarget {
            name,
            target_path: url,
            target_type: TargetType::Url,
            icon_data_url: None,
        });
    }
    let icon_data_url =
        icon_extract::cache(root, &canonical).and_then(|key| icon_extract::read(root, &key));
    Ok(PickedTarget {
        name,
        target_path: path_text(&canonical)?,
        target_type,
        icon_data_url,
    })
}

pub fn accept_drop(app: &AppHandle, path: PathBuf) {
    let Some(db) = app.try_state::<Database>() else {
        return;
    };
    let root = db.root.clone();
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let target_type = if path.is_dir() {
            TargetType::Folder
        } else {
            TargetType::App
        };
        let result = picked_target(&root, &path, target_type);
        let _ = app.emit_to("main", "lumi://shortcut-dropped", result);
    });
}

#[tauri::command]
pub fn list_shortcuts(db: State<'_, Database>) -> Result<Vec<ShortcutItem>, String> {
    let items = db.query(|conn| all(conn))?;
    Ok(items
        .into_iter()
        .map(|item| with_icon(&db.root, item))
        .collect())
}

#[tauri::command]
pub async fn add_shortcut(
    app: AppHandle,
    input: CreateShortcutInput,
) -> Result<ShortcutItem, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.try_state::<Database>().ok_or("本地数据库初始化失败")?;
        let name = input.name.trim();
        validate_name(name)?;
        let (target_path, icon_cache_key) = if input.target_type == TargetType::Url {
            (valid_url(input.target_path.trim())?, None)
        } else {
            let path = local(Path::new(&input.target_path), input.target_type)?;
            (path_text(&path)?, icon_extract::cache(&db.root, &path))
        };
        let item = db.query(|conn| {
            let tx = conn.transaction()?;
            let sort_order = tx.query_row(
                "SELECT COALESCE(MAX(sort_order)+1,0) FROM shortcuts",
                [],
                |row| row.get(0),
            )?;
            let item = ShortcutItem {
                id: Uuid::new_v4().to_string(),
                name: name.to_owned(),
                target_path,
                target_type: input.target_type,
                icon_cache_key,
                icon_data_url: None,
                sort_order,
                created_at: Utc::now().timestamp(),
            };
            insert(&tx, &item)?;
            tx.commit()?;
            Ok(item)
        })?;
        Ok(with_icon(&db.root, item))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn reorder_shortcuts(db: State<'_, Database>, ordered_ids: Vec<String>) -> Result<(), String> {
    db.query(|conn| {
        let tx = conn.transaction()?;
        let current: HashSet<String> = all(&tx)?.into_iter().map(|item| item.id).collect();
        let provided: HashSet<String> = ordered_ids.iter().cloned().collect();
        if ordered_ids.len() != current.len() || provided != current {
            return Err(rusqlite::Error::InvalidQuery);
        }
        let mut update = tx.prepare("UPDATE shortcuts SET sort_order=?1 WHERE id=?2")?;
        for (order, id) in ordered_ids.iter().enumerate() {
            update.execute(params![order as i64, id])?;
        }
        drop(update);
        tx.commit()
    })
    .map_err(|_| "快捷项已变更，请刷新后重新排序".into())
}

#[tauri::command]
pub fn delete_shortcut(db: State<'_, Database>, id: String) -> Result<(), String> {
    db.query(|conn| conn.execute("DELETE FROM shortcuts WHERE id=?1", [id]))
        .map(|_| ())
}

fn wide(value: &OsStr) -> Vec<u16> {
    value.encode_wide().chain(Some(0)).collect()
}

struct ComApartment(bool);
impl ComApartment {
    fn enter() -> windows::core::Result<Self> {
        let result = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) };
        if result == RPC_E_CHANGED_MODE {
            return Ok(Self(false));
        }
        result.ok()?;
        Ok(Self(true))
    }
}
impl Drop for ComApartment {
    fn drop(&mut self) {
        if self.0 {
            unsafe { CoUninitialize() };
        }
    }
}

fn extension(path: &Path) -> String {
    path.extension()
        .and_then(OsStr::to_str)
        .unwrap_or_default()
        .to_ascii_lowercase()
}

fn blocked_file(path: &Path) -> bool {
    matches!(
        extension(path).as_str(),
        "lnk"
            | "url"
            | "website"
            | "pif"
            | "scf"
            | "bat"
            | "cmd"
            | "ps1"
            | "psm1"
            | "vbs"
            | "vbe"
            | "js"
            | "jse"
            | "wsf"
            | "wsh"
            | "hta"
            | "sct"
            | "reg"
            | "scr"
            | "com"
            | "msi"
            | "msp"
    )
}

fn validate_link_arguments(target: &Path, arguments: &str) -> Result<(), String> {
    let blocked = "快捷方式含有无法安全验证的启动参数";
    let program = target
        .file_stem()
        .and_then(OsStr::to_str)
        .unwrap_or_default()
        .to_ascii_lowercase();
    if matches!(
        program.as_str(),
        "cmd"
            | "powershell"
            | "powershell_ise"
            | "pwsh"
            | "wscript"
            | "cscript"
            | "mshta"
            | "rundll32"
            | "regsvr32"
            | "msiexec"
            | "msbuild"
            | "installutil"
            | "regasm"
            | "regsvcs"
            | "wmic"
            | "wsl"
            | "bash"
            | "sh"
            | "git-bash"
            | "wt"
            | "windowsterminal"
            | "py"
            | "python"
            | "pythonw"
            | "node"
            | "deno"
            | "bun"
            | "perl"
            | "ruby"
            | "lua"
            | "java"
            | "javaw"
    ) || arguments
        .chars()
        .any(|value| value.is_control() && value != '\t')
    {
        return Err(blocked.into());
    }
    let command = wide(OsStr::new(&format!("lumidesk {arguments}")));
    let mut count = 0;
    let values = unsafe { CommandLineToArgvW(PCWSTR(command.as_ptr()), &mut count) };
    if values.is_null() {
        return Err(blocked.into());
    }
    let safe = unsafe {
        std::slice::from_raw_parts(values, count as usize)
            .iter()
            .skip(1)
            .all(|value| {
                let Ok(value) = value.to_string() else {
                    return false;
                };
                if valid_url(&value).is_ok() {
                    return true;
                }
                let (option, path) = value
                    .split_once(['=', ':'])
                    .filter(|(name, _)| name.starts_with(['-', '/']))
                    .unwrap_or((&value, &value));
                if matches!(
                    option
                        .trim_start_matches(['-', '/'])
                        .to_ascii_lowercase()
                        .as_str(),
                    "command"
                        | "encodedcommand"
                        | "execute"
                        | "eval"
                        | "run-script"
                        | "load-extension"
                        | "disable-extensions-except"
                        | "remote-debugging-port"
                        | "remote-debugging-pipe"
                        | "no-sandbox"
                ) {
                    return false;
                }
                if valid_url(path).is_ok() {
                    return true;
                }
                let normalized = path.replace('/', "\\");
                !normalized.starts_with(r"\\")
                    && !path.starts_with('@')
                    && !path.contains(['&', '|', '<', '>', '"'])
                    && (!path.contains(':') || validate_path(Path::new(path)).is_ok())
                    && !blocked_file(Path::new(path))
            })
    };
    unsafe {
        let _ = LocalFree(Some(HLOCAL(values.cast())));
    }
    if safe {
        Ok(())
    } else {
        Err(blocked.into())
    }
}

fn resolve_link(path: &Path) -> Result<(String, Option<String>), String> {
    let failed = |_| "无法解析 Windows 快捷方式".to_owned();
    let name = wide(OsStr::new(&path_text(path)?));
    unsafe {
        let _com = ComApartment::enter().map_err(failed)?;
        let link: IShellLinkW =
            CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).map_err(failed)?;
        let file: IPersistFile = link.cast().map_err(failed)?;
        file.Load(PCWSTR(name.as_ptr()), STGM_READ)
            .map_err(failed)?;
        let mut arguments = [0u16; 32768];
        link.GetArguments(&mut arguments).map_err(failed)?;
        let end = arguments
            .iter()
            .position(|c| *c == 0)
            .filter(|end| *end < arguments.len() - 1)
            .ok_or("快捷方式启动参数过长")?;
        let arguments =
            String::from_utf16(&arguments[..end]).map_err(|_| "快捷方式启动参数编码无效")?;
        let mut target = [0u16; 32768];
        link.GetPath(&mut target, std::ptr::null_mut(), 0)
            .map_err(failed)?;
        let target = String::from_utf16_lossy(
            &target[..target.iter().position(|c| *c == 0).unwrap_or(target.len())],
        );
        let target = Path::new(&target);
        validate_path(target)?;
        let kind = if target.is_dir() {
            TargetType::Folder
        } else {
            TargetType::App
        };
        let target = local(target, kind)?;
        if kind == TargetType::App && blocked_file(&target) {
            return Err("Windows 快捷方式指向不支持的文件类型".into());
        }
        let arguments = arguments.trim();
        if arguments.is_empty() {
            return Ok((path_text(&target)?, None));
        }
        if kind != TargetType::App || extension(&target) != "exe" {
            return Err("仅本地应用快捷方式支持启动参数".into());
        }
        validate_link_arguments(&target, arguments)?;
        Ok((path_text(&target)?, Some(arguments.to_owned())))
    }
}

fn shell_target(path: &str, kind: TargetType) -> Result<(String, Option<String>), String> {
    if kind == TargetType::Url {
        return Ok((valid_url(path)?, None));
    }
    let path = local(Path::new(path), kind)?;
    if kind == TargetType::App {
        if extension(&path) == "lnk" {
            return resolve_link(&path);
        }
        if blocked_file(&path) {
            return Err("该快捷方式格式不能安全解析，请直接选择目标或输入 HTTP(S) 网址".into());
        }
    }
    Ok((path_text(&path)?, None))
}

fn open_shell(target: &str, arguments: Option<&str>) -> Result<(), String> {
    let target = wide(OsStr::new(target));
    let arguments = arguments.map(|value| wide(OsStr::new(value)));
    let _com = ComApartment::enter().map_err(|_| "Windows Shell 初始化失败")?;
    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            PCWSTR(target.as_ptr()),
            arguments
                .as_ref()
                .map_or(PCWSTR::null(), |value| PCWSTR(value.as_ptr())),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as isize <= 32 {
        return Err(format!("Windows 无法启动所选目标（{}）", result.0 as isize));
    }
    Ok(())
}

#[tauri::command]
pub async fn open_data_directory(app: AppHandle) -> Result<(), String> {
    let directory = app
        .try_state::<Database>()
        .ok_or("本地数据库初始化失败")?
        .root
        .clone();
    tauri::async_runtime::spawn_blocking(move || {
        let directory = local(&directory, TargetType::Folder)?;
        open_shell(&path_text(&directory)?, None)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn launch_shortcut(app: AppHandle, id: String) -> Result<(), String> {
    let task = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let db = task.try_state::<Database>().ok_or("本地数据库初始化失败")?;
        let item = db.query(|conn| read(conn, &id))?;
        let (target, arguments) = shell_target(&item.target_path, item.target_type)?;
        open_shell(&target, arguments.as_deref())
    })
    .await
    .map_err(|e| e.to_string())??;
    let task = app.clone();
    app.run_on_main_thread(move || {
        let _ = manager::dismiss_main_overlay_if_unlocked(task);
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn shortcut_presets(target_type: TargetType) -> Result<Vec<PickedTarget>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut paths = Vec::<(&str, PathBuf)>::new();
        match target_type {
            TargetType::App => {
                let mut buffer = [0u16; 32768];
                let length = unsafe {
                    windows::Win32::System::SystemInformation::GetSystemDirectoryW(Some(
                        &mut buffer,
                    ))
                } as usize;
                if length > 0 && length < buffer.len() {
                    let directory = PathBuf::from(String::from_utf16_lossy(&buffer[..length]));
                    for (name, file) in [
                        ("记事本", "notepad.exe"),
                        ("画图", "mspaint.exe"),
                        ("任务管理器", "Taskmgr.exe"),
                        ("控制面板", "control.exe"),
                    ] {
                        paths.push((name, directory.join(file)));
                    }
                }
            }
            TargetType::Folder => {
                for (name, folder) in [
                    ("桌面", FOLDERID_Desktop),
                    ("下载目录", FOLDERID_Downloads),
                    ("文档", FOLDERID_Documents),
                    ("截图目录", FOLDERID_Screenshots),
                ] {
                    if let Ok(path) =
                        unsafe { SHGetKnownFolderPath(&folder, KF_FLAG_DEFAULT, None) }
                    {
                        let value = unsafe { path.to_string() };
                        unsafe { windows::Win32::System::Com::CoTaskMemFree(Some(path.0.cast())) };
                        if let Ok(value) = value {
                            paths.push((name, PathBuf::from(value)));
                        }
                    }
                }
            }
            TargetType::Url => {}
        }
        Ok(paths
            .into_iter()
            .filter_map(|(name, path)| {
                let valid = local(&path, target_type).ok()?;
                Some(PickedTarget {
                    name: name.into(),
                    target_path: path_text(&valid).ok()?,
                    target_type,
                    icon_data_url: None,
                })
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rejects_injected_protocols_and_non_local_targets() {
        assert!(valid_url("https://example.org/a?b=2").is_ok());
        assert!(valid_url("file:///c:/windows").is_err());
        assert!(valid_url("https://user:secret@example.org/").is_err());
        assert!(validate_path(Path::new(r"C:\Windows\notepad.exe")).is_ok());
        assert!(validate_path(Path::new(r"\\server\share\test.exe")).is_err());
        assert!(validate_path(Path::new(r"\\.\NUL")).is_err());
        assert!(validate_path(Path::new(r"C:\Test.exe:stream")).is_err());
    }

    #[test]
    fn permits_normal_app_arguments_and_blocks_script_launches() {
        let browser = Path::new(r"C:\Program Files\Browser\browser.exe");
        assert!(
            validate_link_arguments(browser, r#"--incognito "https://example.org/?a=1&b=2""#)
                .is_ok()
        );
        assert!(validate_link_arguments(
            browser,
            r#"--profile-directory="Profile 1" "C:\My Files\document.txt""#
        )
        .is_ok());
        assert!(validate_link_arguments(browser, r"--load-extension=C:\Extension").is_err());
        assert!(validate_link_arguments(browser, r"\\server\share\document.txt").is_err());
        assert!(validate_link_arguments(browser, r"C:\document.txt:stream").is_err());
        assert!(validate_link_arguments(browser, r"C:\shell.cmd").is_err());
        assert!(
            validate_link_arguments(Path::new(r"C:\Windows\System32\cmd.exe"), "/c exit").is_err()
        );
        assert!(blocked_file(Path::new("build.PS1")));
    }

    #[test]
    fn parses_valid_internet_shortcuts_and_rejects_unsafe_urls() {
        let dir = std::env::temp_dir().join(format!("lumidesk-url-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let good = dir.join("GitHub.url");
        std::fs::write(&good, "[InternetShortcut]\r\nURL=https://github.com/explore\r\n").unwrap();
        assert_eq!(
            parse_internet_shortcut(&good).unwrap(),
            "https://github.com/explore"
        );
        let bad = dir.join("Bad.url");
        std::fs::write(&bad, "[InternetShortcut]\r\nURL=file:///C:/Windows/win.ini\r\n").unwrap();
        assert!(parse_internet_shortcut(&bad).is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
