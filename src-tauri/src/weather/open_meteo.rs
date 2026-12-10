use super::{client, wmo_scene, ForecastDay, WeatherForecast, WeatherSnapshot};
use crate::commands::config::CityLocation;
use chrono::Utc;
use serde::Deserialize;
use std::time::Duration;

const GEOCODING: &str = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST: &str = "https://api.open-meteo.com/v1/forecast";
const AIR_QUALITY: &str = "https://air-quality-api.open-meteo.com/v1/air-quality";

#[derive(Deserialize)]
struct Search {
    #[serde(default)]
    results: Vec<Place>,
}

#[derive(Deserialize)]
struct Place {
    name: String,
    latitude: f64,
    longitude: f64,
    country: Option<String>,
    admin1: Option<String>,
    admin2: Option<String>,
    admin3: Option<String>,
}

fn strip_cn_suffix(query: &str) -> Option<&str> {
    let trimmed = query.trim();
    for suffix in ["新区", "自治县", "自治州", "地区", "市", "区", "县"] {
        if let Some(stripped) = trimmed.strip_suffix(suffix) {
            if stripped.chars().count() >= 2 {
                return Some(stripped);
            }
        }
    }
    None
}

async fn search_once(query: &str) -> Result<Vec<CityLocation>, String> {
    let error = |_| "在线搜城不可用，已显示离线匹配".to_owned();
    let data: Search = client()
        .get(GEOCODING)
        .query(&[
            ("name", query),
            ("count", "10"),
            ("language", "zh"),
            ("format", "json"),
        ])
        .timeout(Duration::from_secs(4))
        .send()
        .await
        .map_err(error)?
        .error_for_status()
        .map_err(error)?
        .json()
        .await
        .map_err(error)?;
    let mut cities = Vec::<CityLocation>::new();
    for place in data.results {
        let mut region = Vec::new();
        for part in [place.country, place.admin1, place.admin2, place.admin3]
            .into_iter()
            .flatten()
        {
            if part != place.name && !region.contains(&part) {
                region.push(part);
            }
        }
        let city = CityLocation {
            name: place.name,
            lat: place.latitude,
            lon: place.longitude,
            region: region.join(" · "),
        };
        if city.validate().is_ok() && cities.iter().all(|existing| existing.key() != city.key()) {
            cities.push(city);
        }
    }
    Ok(cities)
}

pub async fn search(query: &str) -> Result<Vec<CityLocation>, String> {
    let results = search_once(query).await?;
    if !results.is_empty() {
        return Ok(results);
    }
    if let Some(fallback) = strip_cn_suffix(query) {
        return search_once(fallback).await;
    }
    Ok(results)
}

#[derive(Deserialize)]
struct Forecast {
    utc_offset_seconds: i32,
    current: Current,
    daily: Daily,
}

#[derive(Deserialize)]
struct Current {
    temperature_2m: f64,
    relative_humidity_2m: f64,
    apparent_temperature: f64,
    is_day: u8,
    weather_code: i32,
}

#[derive(Deserialize)]
struct Daily {
    #[serde(default)]
    time: Vec<String>,
    #[serde(default)]
    weather_code: Vec<Option<i32>>,
    temperature_2m_min: Vec<Option<f64>>,
    temperature_2m_max: Vec<Option<f64>>,
}

#[derive(Deserialize)]
struct Air {
    current: AirCurrent,
}

#[derive(Deserialize)]
struct AirCurrent {
    us_aqi: Option<f64>,
}

fn aqi_level(aqi: f64) -> String {
    (if aqi <= 50.0 {
        "优"
    } else if aqi <= 100.0 {
        "良"
    } else if aqi <= 150.0 {
        "轻度"
    } else if aqi <= 200.0 {
        "中度"
    } else if aqi <= 300.0 {
        "重度"
    } else {
        "严重"
    })
    .into()
}

async fn air(lat: &str, lon: &str) -> Option<f64> {
    client()
        .get(AIR_QUALITY)
        .query(&[
            ("latitude", lat),
            ("longitude", lon),
            ("current", "european_aqi,us_aqi"),
        ])
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json::<Air>()
        .await
        .ok()?
        .current
        .us_aqi
}

pub async fn fetch(city: &CityLocation) -> Result<WeatherSnapshot, String> {
    let lat = city.lat.to_string();
    let lon = city.lon.to_string();
    let forecast =
        async {
            let offline = |_| "Open-Meteo 天气暂不可用".to_owned();
            client()
            .get(FORECAST)
            .query(&[
                ("latitude", lat.as_str()),
                ("longitude", lon.as_str()),
                (
                    "current",
                    "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code",
                ),
                ("daily", "weather_code,temperature_2m_max,temperature_2m_min"),
                ("timezone", "auto"),
                ("forecast_days", "3"),
            ])
            .send()
            .await
            .map_err(offline)?
            .error_for_status()
            .map_err(offline)?
            .json::<Forecast>()
            .await
            .map_err(offline)
        };
    let (forecast, aqi) = tokio::join!(forecast, air(&lat, &lon));
    snapshot(city, forecast?, aqi)
}

fn snapshot(
    city: &CityLocation,
    data: Forecast,
    aqi: Option<f64>,
) -> Result<WeatherSnapshot, String> {
    let Forecast {
        utc_offset_seconds,
        current,
        daily,
    } = data;
    let (scene, weather_text) = wmo_scene(current.weather_code, current.is_day == 1);
    let days = daily
        .time
        .iter()
        .take(3)
        .enumerate()
        .filter_map(|(index, date)| {
            let condition = daily
                .weather_code
                .get(index)
                .copied()
                .flatten()
                .map(|code| wmo_scene(code, true))
                .filter(|(_, text)| *text != "天气未知");
            Some(ForecastDay {
                date: date.parse().ok()?,
                scene: condition.map(|(scene, _)| scene),
                weather_text: condition.map(|(_, text)| text.into()),
                temp_min: daily.temperature_2m_min.get(index).copied().flatten()?,
                temp_max: daily.temperature_2m_max.get(index).copied().flatten()?,
            })
        })
        .collect();
    Ok(WeatherSnapshot {
        scene,
        temp: current.temperature_2m,
        feels_like: current.apparent_temperature,
        humidity: current.relative_humidity_2m,
        temp_min: daily
            .temperature_2m_min
            .first()
            .copied()
            .flatten()
            .ok_or("缺少今日最低温")?,
        temp_max: daily
            .temperature_2m_max
            .first()
            .copied()
            .flatten()
            .ok_or("缺少今日最高温")?,
        aqi,
        aqi_level: aqi.map(aqi_level),
        weather_text: weather_text.into(),
        forecast: Some(WeatherForecast {
            utc_offset_seconds: Some(utc_offset_seconds),
            days,
        }),
        is_stale: false,
        fetched_at: Utc::now().timestamp(),
        city_key: city.key(),
        source: "open_meteo".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::config::AppConfig;

    const THREE_DAYS: &str = r#"{
        "utc_offset_seconds": 28800,
        "current": {"temperature_2m": 5, "relative_humidity_2m": 71, "apparent_temperature": 3, "is_day": 0, "weather_code": 0},
        "daily": {"time": ["2026-12-10", "2026-12-11", "2026-12-12"], "weather_code": [0, 61, 73],
                 "temperature_2m_min": [-3, -1, -5], "temperature_2m_max": [9, 6, 2]}
    }"#;

    #[test]
    fn parses_three_daily_conditions_separately_from_live_weather() {
        let result = snapshot(
            &AppConfig::default().city,
            serde_json::from_str(THREE_DAYS).unwrap(),
            None,
        )
        .unwrap();
        assert_eq!(result.weather_text, "晴夜");
        assert_eq!((result.temp_min, result.temp_max), (-3.0, 9.0));
        let forecast = result.forecast.unwrap();
        assert_eq!(forecast.utc_offset_seconds, Some(28800));
        assert_eq!(
            forecast
                .days
                .iter()
                .map(|day| day.weather_text.as_deref())
                .collect::<Vec<_>>(),
            [Some("晴"), Some("小雨"), Some("中雪")]
        );
        assert_eq!(forecast.days[2].date.to_string(), "2026-12-12");
        assert_eq!(
            (forecast.days[2].temp_min, forecast.days[2].temp_max),
            (-5.0, 2.0)
        );
    }

    #[test]
    fn keeps_the_last_day_aligned_when_a_daily_value_is_missing() {
        let response = THREE_DAYS.replace("[-3, -1, -5]", "[-3, null, -5]");
        let result = snapshot(
            &AppConfig::default().city,
            serde_json::from_str(&response).unwrap(),
            None,
        )
        .unwrap();
        let forecast = result.forecast.unwrap();
        assert_eq!(forecast.days.len(), 2);
        assert_eq!(forecast.days[1].date.to_string(), "2026-12-12");
        assert_eq!(forecast.days[1].weather_text.as_deref(), Some("中雪"));
    }

    #[test]
    fn strips_chinese_admin_suffixes_for_online_fallback() {
        assert_eq!(strip_cn_suffix("海淀区"), Some("海淀"));
        assert_eq!(strip_cn_suffix("清丰县"), Some("清丰"));
        assert_eq!(strip_cn_suffix("浦东新区"), Some("浦东"));
        assert_eq!(strip_cn_suffix("范县"), None);
        assert_eq!(strip_cn_suffix("Tokyo"), None);
    }
}
