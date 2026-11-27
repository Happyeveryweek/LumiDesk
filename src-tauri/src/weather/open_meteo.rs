use super::{client, wmo_scene, WeatherSnapshot};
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
    temperature_2m_min: Vec<f64>,
    temperature_2m_max: Vec<f64>,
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
    let forecast = async {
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
                ("daily", "temperature_2m_max,temperature_2m_min"),
                ("timezone", "auto"),
                ("forecast_days", "1"),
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
    let data = forecast?;
    let current = data.current;
    let (scene, weather_text) = wmo_scene(current.weather_code, current.is_day == 1);
    Ok(WeatherSnapshot {
        scene,
        temp: current.temperature_2m,
        feels_like: current.apparent_temperature,
        humidity: current.relative_humidity_2m,
        temp_min: *data
            .daily
            .temperature_2m_min
            .first()
            .ok_or("缺少今日最低温")?,
        temp_max: *data
            .daily
            .temperature_2m_max
            .first()
            .ok_or("缺少今日最高温")?,
        aqi,
        aqi_level: aqi.map(aqi_level),
        weather_text: weather_text.into(),
        is_stale: false,
        fetched_at: Utc::now().timestamp(),
        city_key: city.key(),
        source: "open_meteo".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_chinese_admin_suffixes_for_online_fallback() {
        assert_eq!(strip_cn_suffix("海淀区"), Some("海淀"));
        assert_eq!(strip_cn_suffix("清丰县"), Some("清丰"));
        assert_eq!(strip_cn_suffix("浦东新区"), Some("浦东"));
        assert_eq!(strip_cn_suffix("范县"), None);
        assert_eq!(strip_cn_suffix("Tokyo"), None);
    }
}
