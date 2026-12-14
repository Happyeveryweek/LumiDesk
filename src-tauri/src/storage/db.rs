use rusqlite::{Connection, OpenFlags};
use std::{
    fs,
    io::ErrorKind,
    os::windows::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

const SCHEMA_VERSION: i64 = 2;
const DB_FILE: &str = "lumidesk.db";
const LEGACY_FILES: &[&str] = &["weather_cache.json"];
const LEGACY_DIRS: &[&str] = &["logs", "cache"];
const REPARSE_POINT: u32 = 0x400;
const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, tag TEXT, note TEXT,
  priority INTEGER NOT NULL DEFAULT 1, pinned INTEGER NOT NULL DEFAULT 0,
  due_date TEXT, due_time TEXT, is_completed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS shortcuts (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, target_path TEXT NOT NULL, target_type TEXT NOT NULL,
  icon_cache_key TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS weather_cache (
  city_key TEXT PRIMARY KEY, city_name TEXT NOT NULL, latitude REAL NOT NULL,
  longitude REAL NOT NULL, provider TEXT NOT NULL, payload_json TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS favorite_wallpapers (
  id TEXT PRIMARY KEY, source TEXT NOT NULL, title TEXT NOT NULL, credit TEXT,
  scene TEXT, file_name TEXT, asset_key TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS favorite_quotes (
  id TEXT PRIMARY KEY, text TEXT NOT NULL UNIQUE, author TEXT,
  source TEXT NOT NULL, scene TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS blocked_wallpapers (
  id TEXT PRIMARY KEY, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_todos_query ON todos (is_completed, pinned DESC, due_date, priority DESC);
CREATE INDEX IF NOT EXISTS idx_shortcuts_sort ON shortcuts (sort_order ASC);
CREATE INDEX IF NOT EXISTS idx_favorite_wallpapers_created ON favorite_wallpapers (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_favorite_quotes_created ON favorite_quotes (created_at DESC);
";

pub struct Database {
    pub root: PathBuf,
    connection: Mutex<Connection>,
}

impl Database {
    pub fn open(root: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        cleanup_legacy(&root)?;
        let path = root.join(DB_FILE);
        let mut connection = Connection::open(path).map_err(|e| e.to_string())?;
        connection
            .busy_timeout(Duration::from_secs(4))
            .map_err(|e| e.to_string())?;
        connection
            .execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")
            .map_err(|e| e.to_string())?;
        let tx = connection.transaction().map_err(|e| e.to_string())?;
        tx.execute_batch(SCHEMA).map_err(|e| e.to_string())?;
        tx.pragma_update(None, "user_version", SCHEMA_VERSION)
            .map_err(|e| e.to_string())?;
        tx.commit().map_err(|e| e.to_string())?;
        Ok(Self {
            root,
            connection: Mutex::new(connection),
        })
    }

    pub fn query<T>(
        &self,
        run: impl FnOnce(&mut Connection) -> rusqlite::Result<T>,
    ) -> Result<T, String> {
        let mut connection = self.connection.lock().map_err(|_| "本地数据库锁不可用")?;
        run(&mut connection).map_err(|e| e.to_string())
    }

    #[cfg(test)]
    pub fn for_test() -> Self {
        let connection = Connection::open_in_memory().unwrap();
        connection.execute_batch(SCHEMA).unwrap();
        Self {
            root: PathBuf::new(),
            connection: Mutex::new(connection),
        }
    }
}

fn remove(path: &Path, directory: bool) -> std::io::Result<()> {
    let result = if directory {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    };
    match result {
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(()),
        result => result,
    }
}

fn cleanup_legacy(root: &Path) -> Result<(), String> {
    let fail = |error| format!("无法清理旧版 LumiDesk 文件：{error}");
    let metadata = fs::symlink_metadata(root).map_err(fail)?;
    if metadata.file_attributes() & REPARSE_POINT != 0 {
        return Err("LumiDesk 数据目录必须是普通本地目录".into());
    }

    let database = root.join(DB_FILE);
    let database_exists = database.try_exists().map_err(fail)?;
    let legacy_database = if database_exists {
        let metadata = fs::symlink_metadata(&database).map_err(fail)?;
        if metadata.file_attributes() & REPARSE_POINT != 0 {
            return Err("LumiDesk 数据库必须是普通本地文件".into());
        }
        let db = Connection::open_with_flags(&database, OpenFlags::SQLITE_OPEN_READ_ONLY)
            .map_err(|e| format!("无法读取 LumiDesk 数据库版本：{e}"))?;
        let version: i64 = db
            .pragma_query_value(None, "user_version", |row| row.get(0))
            .map_err(|e| format!("无法读取 LumiDesk 数据库版本：{e}"))?;
        version != SCHEMA_VERSION
    } else {
        false
    };
    let exists = |name: &str| root.join(name).try_exists().map_err(fail);
    let legacy_without_database = !database_exists
        && !exists("config.json")?
        && (exists("weather_cache.json")? || exists("logs")? || exists("cache")?);

    if legacy_database || legacy_without_database {
        remove(&root.join("icons"), true).map_err(fail)?;
        remove(&root.join("config.json"), false).map_err(fail)?;
    }
    for name in LEGACY_FILES {
        remove(&root.join(name), false).map_err(fail)?;
    }
    for name in LEGACY_DIRS {
        remove(&root.join(name), true).map_err(fail)?;
    }
    if legacy_database || !database_exists {
        for name in ["lumidesk.db-wal", "lumidesk.db-shm"] {
            remove(&root.join(name), false).map_err(fail)?;
        }
        // Retain the legacy version marker until the other removals succeed.
        if legacy_database {
            remove(&database, false).map_err(fail)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct DataDirectory(PathBuf);

    impl DataDirectory {
        fn new() -> Self {
            let root = std::env::temp_dir().join(format!("lumidesk-db-{}", uuid::Uuid::new_v4()));
            fs::create_dir(&root).unwrap();
            Self(root)
        }
    }

    impl Drop for DataDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn recreates_legacy_database_and_preserves_backups() {
        let data = DataDirectory::new();
        let root = &data.0;
        let old = Connection::open(root.join("LumiDesk.db")).unwrap();
        old.execute_batch("PRAGMA user_version = 1; CREATE TABLE legacy (id INTEGER);")
            .unwrap();
        drop(old);
        for file in [
            "LumiDesk.db-wal",
            "LumiDesk.db-shm",
            "weather_cache.json",
            "config.json",
        ] {
            fs::write(root.join(file), []).unwrap();
        }
        for name in ["icons", "logs", "cache", "backups"] {
            fs::create_dir(root.join(name)).unwrap();
            fs::write(root.join(name).join("marker"), []).unwrap();
        }
        let db = Database::open(root.clone()).unwrap();
        assert!(!root.join("weather_cache.json").exists());
        assert!(!root.join("config.json").exists());
        for name in ["icons", "logs", "cache"] {
            assert!(!root.join(name).exists());
        }
        assert!(root.join("backups").join("marker").is_file());
        let (version, journal, old_table) = db
            .query(|conn| {
                Ok((
                    conn.pragma_query_value(None, "user_version", |row| row.get::<_, i64>(0))?,
                    conn.pragma_query_value(None, "journal_mode", |row| row.get::<_, String>(0))?,
                    conn.query_row(
                        "SELECT count(*) FROM sqlite_master WHERE name='legacy'",
                        [],
                        |row| row.get::<_, i64>(0),
                    )?,
                ))
            })
            .unwrap();
        assert_eq!((version, journal.as_str(), old_table), (2, "wal", 0));
    }

    #[test]
    fn leaves_v2_data_and_preferences_intact() {
        let data = DataDirectory::new();
        let root = &data.0;
        let original = Database::open(root.clone()).unwrap();
        original
            .query(|conn| conn.execute_batch("CREATE TABLE retained (id INTEGER)"))
            .unwrap();
        fs::write(root.join("config.json"), "{}").unwrap();
        fs::create_dir(root.join("icons")).unwrap();
        fs::write(root.join("icons").join("saved.webp"), []).unwrap();
        fs::write(root.join("weather_cache.json"), []).unwrap();
        let reopened = Database::open(root.clone()).unwrap();
        assert!(reopened
            .query(|conn| conn.prepare("SELECT * FROM retained").map(|_| ()))
            .is_ok());
        assert_eq!(fs::read_to_string(root.join("config.json")).unwrap(), "{}");
        assert!(root.join("icons").join("saved.webp").is_file());
        assert!(!root.join("weather_cache.json").exists());
    }
}
