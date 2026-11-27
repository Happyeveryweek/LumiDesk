use crate::storage::{config::read_json, db::Database};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use tauri::State;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum DayType {
    Rest,
    Work,
}

#[derive(Deserialize, Serialize)]
pub struct Holiday {
    #[serde(rename = "type")]
    kind: DayType,
    name: String,
}

#[tauri::command]
pub fn get_holidays_override(db: State<'_, Database>) -> Result<BTreeMap<String, Holiday>, String> {
    let mut dates =
        read_json::<BTreeMap<String, Holiday>>(&db.root.join("holidays.json"))?.unwrap_or_default();
    dates.retain(|day, entry| {
        day.len() == 10
            && NaiveDate::parse_from_str(day, "%Y-%m-%d").is_ok()
            && !entry.name.trim().is_empty()
            && entry.name.chars().count() <= 100
    });
    Ok(dates)
}
