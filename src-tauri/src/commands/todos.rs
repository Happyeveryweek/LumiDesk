use crate::storage::db::Database;
use chrono::{NaiveDate, NaiveTime, Utc};
use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use uuid::Uuid;

const TODO_COLUMNS: &str = "id,title,tag,note,priority,pinned,due_date,due_time,is_completed,completed_at,sort_order,created_at,updated_at";

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TodoItem {
    pub id: String,
    pub title: String,
    pub tag: Option<String>,
    pub note: Option<String>,
    pub priority: u8,
    pub pinned: bool,
    pub due_date: Option<String>,
    pub due_time: Option<String>,
    pub is_completed: bool,
    pub completed_at: Option<i64>,
    pub sort_order: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertTodoInput {
    id: Option<String>,
    title: String,
    tag: Option<String>,
    note: Option<String>,
    priority: u8,
    due_date: Option<String>,
    due_time: Option<String>,
}

fn item(row: &Row<'_>) -> rusqlite::Result<TodoItem> {
    Ok(TodoItem {
        id: row.get(0)?,
        title: row.get(1)?,
        tag: row.get(2)?,
        note: row.get(3)?,
        priority: row.get(4)?,
        pinned: row.get(5)?,
        due_date: row.get(6)?,
        due_time: row.get(7)?,
        is_completed: row.get(8)?,
        completed_at: row.get(9)?,
        sort_order: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

pub fn all(db: &Connection) -> rusqlite::Result<Vec<TodoItem>> {
    let mut query = db.prepare(&format!("SELECT {TODO_COLUMNS} FROM todos ORDER BY pinned DESC, priority DESC, due_date IS NULL, due_date, due_time IS NULL, due_time, sort_order, created_at DESC"))?;
    let rows = query.query_map([], item)?;
    rows.collect()
}

pub fn read(db: &Connection, id: &str) -> rusqlite::Result<TodoItem> {
    db.query_row(
        &format!("SELECT {TODO_COLUMNS} FROM todos WHERE id=?1"),
        [id],
        item,
    )
}

pub fn insert(db: &Connection, row: &TodoItem, skip_existing: bool) -> rusqlite::Result<usize> {
    let insert = if skip_existing {
        "INSERT OR IGNORE"
    } else {
        "INSERT"
    };
    db.execute(&format!("{insert} INTO todos ({TODO_COLUMNS}) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)"),
        params![row.id,row.title,row.tag,row.note,row.priority,row.pinned,row.due_date,row.due_time,row.is_completed,row.completed_at,row.sort_order,row.created_at,row.updated_at])
}

fn validate_fields(
    title: &str,
    tag: Option<&str>,
    note: Option<&str>,
    priority: u8,
    date: Option<&str>,
    time: Option<&str>,
) -> Result<(), String> {
    if title.trim().is_empty() || title.chars().count() > 2000 {
        return Err("待办内容须为 1–2000 字".into());
    }
    if priority > 2
        || tag.is_some_and(|text| text.chars().count() > 80)
        || note.is_some_and(|text| text.chars().count() > 20_000)
    {
        return Err("待办优先级、标签或备注超出范围".into());
    }
    if date.is_some_and(|date| {
        date.len() != 10 || NaiveDate::parse_from_str(date, "%Y-%m-%d").is_err()
    }) {
        return Err("计划日期无效".into());
    }
    if time.is_some_and(|time| time.len() != 5 || NaiveTime::parse_from_str(time, "%H:%M").is_err())
        || (time.is_some() && date.is_none())
    {
        return Err("提醒时间需要有效的计划日期和 HH:mm 时间".into());
    }
    Ok(())
}

pub fn validate(row: &TodoItem) -> Result<(), String> {
    if row.id.is_empty() || row.id.len() > 128 {
        return Err("待办 ID 无效".into());
    }
    validate_fields(
        &row.title,
        row.tag.as_deref(),
        row.note.as_deref(),
        row.priority,
        row.due_date.as_deref(),
        row.due_time.as_deref(),
    )
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActiveCount {
    pub active_count: i64,
}

pub fn announce(app: &AppHandle) {
    if let Ok(active_count) = count(&app.state()) {
        let _ = app.emit("lumi://todos-changed", ActiveCount { active_count });
    }
}

fn count(db: &Database) -> Result<i64, String> {
    db.query(|conn| {
        conn.query_row(
            "SELECT count(*) FROM todos WHERE is_completed=0",
            [],
            |row| row.get(0),
        )
    })
}

#[tauri::command]
pub fn get_active_todo_count(db: State<'_, Database>) -> Result<i64, String> {
    count(&db)
}

#[tauri::command]
pub fn list_todos(db: State<'_, Database>) -> Result<Vec<TodoItem>, String> {
    db.query(|conn| all(conn))
}

fn clean(value: Option<String>) -> Option<String> {
    value
        .map(|text| text.trim().to_owned())
        .filter(|text| !text.is_empty())
}

fn upsert(db: &Database, input: UpsertTodoInput) -> Result<TodoItem, String> {
    let title = input.title.trim();
    let tag = clean(input.tag);
    let note = clean(input.note);
    let due_date = clean(input.due_date);
    let due_time = clean(input.due_time);
    validate_fields(
        title,
        tag.as_deref(),
        note.as_deref(),
        input.priority,
        due_date.as_deref(),
        due_time.as_deref(),
    )?;
    let time = Utc::now().timestamp();
    db.query(|conn| {
        let tx = conn.transaction()?;
        let row = if let Some(id) = input.id {
            tx.execute("UPDATE todos SET title=?1,tag=?2,note=?3,priority=?4,due_date=?5,due_time=?6,updated_at=?7 WHERE id=?8",
                params![title,tag,note,input.priority,due_date,due_time,time,id])?;
            read(&tx, &id)?
        } else {
            let next_order: i64 = tx.query_row(
                "SELECT COALESCE(MIN(sort_order), 1) - 1 FROM todos",
                [],
                |row| row.get(0),
            )?;
            let row = TodoItem {
                id: Uuid::new_v4().to_string(), title: title.to_owned(), tag, note,
                priority: input.priority, pinned: false, due_date, due_time, is_completed: false,
                completed_at: None, sort_order: next_order, created_at: time, updated_at: time,
            };
            insert(&tx, &row, false)?;
            row
        };
        tx.commit()?;
        Ok(row)
    })
}

#[tauri::command]
pub fn upsert_todo(
    app: AppHandle,
    db: State<'_, Database>,
    input: UpsertTodoInput,
) -> Result<TodoItem, String> {
    let row = upsert(&db, input)?;
    announce(&app);
    Ok(row)
}

fn toggle(db: &Database, id: &str, pinned: bool) -> Result<TodoItem, String> {
    let time = Utc::now().timestamp();
    let sql = if pinned {
        "UPDATE todos SET pinned=NOT pinned,updated_at=?1 WHERE id=?2"
    } else {
        "UPDATE todos SET is_completed=NOT is_completed,completed_at=CASE WHEN is_completed=0 THEN ?1 ELSE NULL END,updated_at=?1 WHERE id=?2"
    };
    db.query(|conn| {
        let tx = conn.transaction()?;
        tx.execute(sql, params![time, id])?;
        let row = read(&tx, id)?;
        tx.commit()?;
        Ok(row)
    })
}

#[tauri::command]
pub fn toggle_todo(
    app: AppHandle,
    db: State<'_, Database>,
    id: String,
) -> Result<TodoItem, String> {
    let row = toggle(&db, &id, false)?;
    announce(&app);
    Ok(row)
}

#[tauri::command]
pub fn toggle_pin_todo(db: State<'_, Database>, id: String) -> Result<TodoItem, String> {
    toggle(&db, &id, true)
}

#[tauri::command]
pub fn delete_todo(app: AppHandle, db: State<'_, Database>, id: String) -> Result<(), String> {
    db.query(|conn| conn.execute("DELETE FROM todos WHERE id=?1", [id]))?;
    announce(&app);
    Ok(())
}

#[tauri::command]
pub fn clear_completed_todos(app: AppHandle, db: State<'_, Database>) -> Result<usize, String> {
    let count = db.query(|conn| conn.execute("DELETE FROM todos WHERE is_completed=1", []))?;
    announce(&app);
    Ok(count)
}

fn reorder(db: &Database, ids: &[String]) -> Result<(), String> {
    if ids.iter().any(|id| id.is_empty() || id.len() > 128) {
        return Err("待办排序参数无效".into());
    }
    let time = Utc::now().timestamp();
    db.query(|conn| {
        let tx = conn.transaction()?;
        for (index, id) in ids.iter().enumerate() {
            tx.execute(
                "UPDATE todos SET sort_order=?1, updated_at=?2 WHERE id=?3",
                params![index as i64, time, id],
            )?;
        }
        tx.commit()
    })
}

#[tauri::command]
pub fn reorder_todos(db: State<'_, Database>, ids: Vec<String>) -> Result<(), String> {
    reorder(&db, &ids)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_due_time_notes_and_completion_state() {
        let db = Database::for_test();
        let todo = upsert(
            &db,
            UpsertTodoInput {
                id: None,
                title: "  夜读  ".into(),
                tag: Some("书".into()),
                note: Some("甲\n乙".into()),
                priority: 2,
                due_date: Some("2026-11-26".into()),
                due_time: Some("21:05".into()),
            },
        )
        .unwrap();
        assert_eq!(todo.title, "夜读");
        assert_eq!(todo.note.as_deref(), Some("甲\n乙"));
        assert!(toggle(&db, &todo.id, true).unwrap().pinned);
        assert!(toggle(&db, &todo.id, false).unwrap().completed_at.is_some());
        assert!(!toggle(&db, &todo.id, false).unwrap().is_completed);
        assert_eq!(count(&db).unwrap(), 1);
        assert!(validate_fields("标题", None, None, 1, Some("2026-02-29"), None).is_err());

        let multiline = upsert(
            &db,
            UpsertTodoInput {
                id: None,
                title: format!("第一行摘要\n第二行详细内容\n{}", "字".repeat(400)),
                tag: None,
                note: None,
                priority: 1,
                due_date: None,
                due_time: None,
            },
        )
        .unwrap();
        assert!(multiline.title.contains('\n'));
        assert!(validate_fields(&"字".repeat(2000), None, None, 1, None, None).is_ok());
        assert!(validate_fields(&"字".repeat(2001), None, None, 1, None, None).is_err());

        reorder(&db, &[multiline.id.clone(), todo.id.clone()]).unwrap();
        let rows = db.query(|conn| all(conn)).unwrap();
        let by_id: std::collections::HashMap<_, _> = rows.into_iter().map(|r| (r.id.clone(), r.sort_order)).collect();
        assert_eq!(by_id.get(&multiline.id), Some(&0));
        assert_eq!(by_id.get(&todo.id), Some(&1));
        assert!(reorder(&db, &[String::new()]).is_err());
    }
}
