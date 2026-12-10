mod geolocate;
mod open_meteo;
pub mod qweather;

use crate::{
    commands::config::{self, CityLocation, CityMode, ConfigState, ConfigView, WeatherProvider},
    storage::db::Database,
};
use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{
    sync::{atomic::Ordering::SeqCst, OnceLock},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::{oneshot, Mutex};

const MAX_CACHE_AGE: i64 = 30 * 60;
static REFRESH: Mutex<()> = Mutex::const_new(());

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .connect_timeout(Duration::from_secs(3))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("initialize HTTP client")
    })
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherSnapshot {
    pub scene: Scene,
    pub temp: f64,
    pub temp_min: f64,
    pub temp_max: f64,
    pub feels_like: f64,
    pub humidity: f64,
    pub aqi: Option<f64>,
    pub aqi_level: Option<String>,
    pub weather_text: String,
    pub forecast: Option<WeatherForecast>,
    pub is_stale: bool,
    pub fetched_at: i64,
    pub city_key: String,
    pub source: String,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherForecast {
    pub utc_offset_seconds: Option<i32>,
    pub days: Vec<ForecastDay>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ForecastDay {
    pub date: chrono::NaiveDate,
    pub scene: Option<Scene>,
    pub weather_text: Option<String>,
    pub temp_min: f64,
    pub temp_max: f64,
}

#[derive(Clone, Copy, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Scene {
    Rain,
    Snow,
    Sunny,
    Mist,
    Storm,
    Starry,
}

pub fn wmo_scene(code: i32, day: bool) -> (Scene, &'static str) {
    use Scene::*;
    match code {
        0 if day => (Sunny, "晴"),
        0 => (Starry, "晴夜"),
        1 | 2 if day => (Sunny, "多云"),
        1 | 2 => (Starry, "夜间多云"),
        3 => (Mist, "阴"),
        45 | 48 => (Mist, "雾"),
        51..=60 | 61 | 66 => (Rain, "小雨"),
        62 | 63 => (Rain, "中雨"),
        64 | 65 | 67 => (Rain, "大雨"),
        80..=82 => (Rain, "阵雨"),
        71 | 72 | 76 | 77 | 85 => (Snow, "小雪"),
        73 | 74 => (Snow, "中雪"),
        75 | 86 => (Snow, "大雪"),
        95 | 96 | 99 => (Storm, "雷阵雨"),
        _ => (Mist, "天气未知"),
    }
}

fn cached(db: &Database, key: &str) -> Result<Option<WeatherSnapshot>, String> {
    let value: Option<String> = db.query(|conn| {
        conn.query_row(
            "SELECT payload_json FROM weather_cache WHERE city_key=?1",
            [key],
            |row| row.get(0),
        )
        .optional()
    })?;
    Ok(value.and_then(|value| serde_json::from_str(&value).ok()))
}

fn cache(db: &Database, city: &CityLocation, weather: &WeatherSnapshot) -> Result<(), String> {
    let payload = serde_json::to_string(weather).map_err(|e| e.to_string())?;
    db.query(|conn| conn.execute(
        "INSERT INTO weather_cache (city_key,city_name,latitude,longitude,provider,payload_json,fetched_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7)
         ON CONFLICT(city_key) DO UPDATE SET city_name=excluded.city_name, latitude=excluded.latitude, longitude=excluded.longitude,
          provider=excluded.provider,payload_json=excluded.payload_json,fetched_at=excluded.fetched_at",
        params![weather.city_key,city.name,city.lat,city.lon,weather.source,payload,weather.fetched_at],
    )).map(|_| ())
}

#[tauri::command]
pub fn get_cached_weather(app: AppHandle) -> Result<Option<WeatherSnapshot>, String> {
    let db = app.try_state::<Database>().ok_or("本地数据库初始化失败")?;
    let config = config::current(&app);
    Ok(cached(&db, &config.city.key())?.map(|mut weather| {
        weather.is_stale |= weather.source != config.weather_provider.as_str()
            || !(0..MAX_CACHE_AGE).contains(&(Utc::now().timestamp() - weather.fetched_at));
        weather
    }))
}

#[tauri::command]
pub async fn get_weather(app: AppHandle, force_refresh: bool) -> Result<WeatherSnapshot, String> {
    let _request = REFRESH.lock().await;
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let db = app.try_state::<Database>().ok_or("本地数据库初始化失败")?;
    let epoch = state.city_epoch.load(SeqCst);
    let config = config::current(&app);
    let key = config.city.key();
    let stored = cached(&db, &key)?;
    let now = Utc::now().timestamp();
    if let Some(weather) = stored.as_ref().filter(|entry| {
        !force_refresh
            && entry.forecast.is_some()
            && entry.source == config.weather_provider.as_str()
            && (0..MAX_CACHE_AGE).contains(&(now - entry.fetched_at))
    }) {
        return Ok(weather.clone());
    }
    let result = match config.weather_provider {
        WeatherProvider::OpenMeteo => open_meteo::fetch(&config.city).await,
        WeatherProvider::Qweather => qweather::fetch(&config).await,
    };
    if state.city_epoch.load(SeqCst) != epoch {
        return Err("城市或天气源已切换".into());
    }
    let weather = match result {
        Ok(weather) => {
            cache(&db, &config.city, &weather)?;
            weather
        }
        Err(error) => match stored {
            Some(mut weather) => {
                weather.is_stale = true;
                weather
            }
            None => return Err(error),
        },
    };
    let _ = app.emit("lumi://weather-updated", &weather);
    Ok(weather)
}

pub async fn locate(app: AppHandle, first_launch: bool) -> Result<CityLocation, String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let epoch = state.city_epoch.load(SeqCst);
    if first_launch && config::current(&app).city_mode == CityMode::Manual {
        return Err("城市处于手动锁定".into());
    }
    let city = geolocate::locate().await?;
    let selected = city.clone();
    let (reply, result) = oneshot::channel();
    let task = app.clone();
    app.run_on_main_thread(move || {
        let _ = reply.send(config::select_city(
            &task,
            selected,
            CityMode::Auto,
            Some(epoch),
        ));
    })
    .map_err(|e| e.to_string())?;
    result.await.map_err(|_| "定位更新已取消")??;
    Ok(city)
}

#[tauri::command]
pub async fn auto_locate_city(app: AppHandle) -> Result<CityLocation, String> {
    locate(app, false).await
}

#[tauri::command]
pub fn set_manual_city(app: AppHandle, city: CityLocation) -> Result<ConfigView, String> {
    config::select_city(&app, city, CityMode::Manual, None)
}

#[tauri::command]
pub async fn search_cities(keyword: String) -> Result<Vec<CityLocation>, String> {
    let query = keyword.trim();
    if query.is_empty() {
        return Ok(Vec::new());
    }
    if query.chars().count() > 80 {
        return Err("城市搜索文字过长".into());
    }
    open_meteo::search(query).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_weather_cache_written_before_forecasts() {
        let payload = r#"{"scene":"starry","temp":5,"tempMin":-3,"tempMax":9,"feelsLike":3,
            "humidity":71,"aqi":null,"aqiLevel":null,"weatherText":"晴夜","isStale":false,
            "fetchedAt":1765385600,"cityKey":"34.83,114.82","source":"open_meteo"}"#;
        let weather: WeatherSnapshot = serde_json::from_str(payload).unwrap();
        assert_eq!(weather.temp, 5.0);
        assert!(weather.forecast.is_none());
    }

    #[test]
    fn wmo_maps_all_six_scenes_and_day_night() {
        for (code, day, expected) in [
            (0, true, Scene::Sunny),
            (2, false, Scene::Starry),
            (48, false, Scene::Mist),
            (81, true, Scene::Rain),
            (77, true, Scene::Snow),
            (99, false, Scene::Storm),
        ] {
            assert_eq!(wmo_scene(code, day).0, expected);
        }
    }
}
