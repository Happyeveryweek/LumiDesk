use super::client;
use crate::commands::config::CityLocation;
use serde::Deserialize;
use std::time::Duration;

const PRIMARY: &str = "https://ipwho.is/?lang=zh-CN";
const BACKUP: &str = "https://ipapi.co/json/";
const TIMEOUT: Duration = Duration::from_secs(3);

#[derive(Deserialize)]
struct IpPlace {
    success: Option<bool>,
    error: Option<bool>,
    city: String,
    region: Option<String>,
    latitude: f64,
    longitude: f64,
}

async fn fetch(endpoint: &str) -> Option<CityLocation> {
    let place = client()
        .get(endpoint)
        .timeout(TIMEOUT)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json::<IpPlace>()
        .await
        .ok()?;
    if place.success == Some(false) || place.error == Some(true) {
        return None;
    }
    let city = CityLocation {
        name: place.city,
        region: place.region.unwrap_or_default(),
        lat: place.latitude,
        lon: place.longitude,
    };
    city.validate().ok()?;
    Some(city)
}

pub async fn locate() -> Result<CityLocation, String> {
    if let Some(city) = fetch(PRIMARY).await {
        return Ok(city);
    }
    fetch(BACKUP)
        .await
        .ok_or_else(|| "自动定位不可用，请搜索或选择常用城市".into())
}
