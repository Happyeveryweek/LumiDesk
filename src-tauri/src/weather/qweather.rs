use super::{client, ForecastDay, Scene, WeatherForecast, WeatherSnapshot};
use crate::commands::config::{AppConfig, CityLocation};
use base64::{engine::general_purpose::STANDARD, Engine};
use chrono::{DateTime, NaiveTime, Utc};
use reqwest::{header::HeaderValue, Url};
use serde::{de::DeserializeOwned, Deserialize};
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{LocalFree, HLOCAL},
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    },
};

const API_ERROR: &str = "和风天气暂不可用，请检查 API Host 或凭据";

pub fn host(value: &str) -> Result<String, String> {
    let value = value.trim();
    let url = if value.contains("://") {
        value.to_owned()
    } else {
        format!("https://{value}")
    };
    let invalid = "API Host 必须是和风天气控制台中的 HTTPS 域名";
    let parsed = Url::parse(&url).map_err(|_| invalid)?;
    let domain = parsed.domain().ok_or(invalid)?;
    if parsed.scheme() != "https"
        || !domain.ends_with(".qweatherapi.com")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.port().is_some()
        || parsed.path() != "/"
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(invalid.into());
    }
    Ok(domain.to_owned())
}

struct DpapiOutput(CRYPT_INTEGER_BLOB);

impl DpapiOutput {
    fn bytes(&self) -> &[u8] {
        if self.0.pbData.is_null() {
            return &[];
        }
        unsafe { std::slice::from_raw_parts(self.0.pbData, self.0.cbData as usize) }
    }
}

impl Drop for DpapiOutput {
    fn drop(&mut self) {
        if !self.0.pbData.is_null() {
            unsafe {
                std::ptr::write_bytes(self.0.pbData, 0, self.0.cbData as usize);
                let _ = LocalFree(Some(HLOCAL(self.0.pbData.cast())));
            }
        }
    }
}

pub fn protect_key(key: &str) -> Result<String, String> {
    if key.is_empty() {
        return Ok(String::new());
    }
    if key.len() > 256 || !key.bytes().all(|byte| byte.is_ascii_graphic()) {
        return Err("和风天气 API Key 格式无效".into());
    }
    let input = CRYPT_INTEGER_BLOB {
        cbData: key.len() as u32,
        pbData: key.as_ptr().cast_mut(),
    };
    let mut output = DpapiOutput(CRYPT_INTEGER_BLOB::default());
    unsafe {
        CryptProtectData(
            &input,
            PCWSTR::null(),
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output.0,
        )
    }
    .map_err(|_| "无法使用 Windows DPAPI 加密 API Key")?;
    Ok(STANDARD.encode(output.bytes()))
}

fn credentials(ciphertext: &str) -> Result<HeaderValue, String> {
    let mut encrypted = STANDARD.decode(ciphertext).map_err(|_| API_ERROR)?;
    let input = CRYPT_INTEGER_BLOB {
        cbData: encrypted.len() as u32,
        pbData: encrypted.as_mut_ptr(),
    };
    let mut output = DpapiOutput(CRYPT_INTEGER_BLOB::default());
    unsafe {
        CryptUnprotectData(
            &input,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output.0,
        )
    }
    .map_err(|_| API_ERROR)?;
    let mut value = HeaderValue::from_bytes(output.bytes()).map_err(|_| API_ERROR)?;
    value.set_sensitive(true);
    Ok(value)
}

#[derive(Deserialize)]
struct CurrentResponse {
    code: String,
    now: Option<Current>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Current {
    obs_time: String,
    icon: String,
    text: String,
    temp: String,
    feels_like: String,
    humidity: String,
}

#[derive(Deserialize)]
struct DailyResponse {
    code: String,
    #[serde(default)]
    daily: Vec<Day>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Day {
    fx_date: String,
    temp_min: Option<String>,
    temp_max: Option<String>,
    icon_day: Option<String>,
    text_day: Option<String>,
    sunrise: Option<String>,
    sunset: Option<String>,
}

#[derive(Deserialize)]
struct Air {
    indexes: Vec<AirIndex>,
}

#[derive(Deserialize)]
struct AirIndex {
    code: String,
    category: String,
    aqi: Option<f64>,
}

fn observation_time(value: &str) -> Option<chrono::DateTime<chrono::FixedOffset>> {
    DateTime::parse_from_rfc3339(value)
        .or_else(|_| DateTime::parse_from_str(value, "%Y-%m-%dT%H:%M%:z"))
        .ok()
}

fn day_at(current: &Current, forecast: &Day) -> bool {
    let parse = |value: Option<&str>| NaiveTime::parse_from_str(value?, "%H:%M").ok();
    if let (Some(now), Some(sunrise), Some(sunset)) = (
        observation_time(&current.obs_time),
        parse(forecast.sunrise.as_deref()),
        parse(forecast.sunset.as_deref()),
    ) {
        return (sunrise..sunset).contains(&now.time());
    }
    !matches!(current.icon.as_str(), "150" | "151" | "152" | "153" | "154")
}

fn scene(code: &str, day: bool) -> Scene {
    match code.parse::<u16>().unwrap_or(999) {
        302..=304 => Scene::Storm,
        300..=399 => Scene::Rain,
        400..=499 => Scene::Snow,
        100..=103 | 150..=153 if day => Scene::Sunny,
        100..=103 | 150..=153 => Scene::Starry,
        _ => Scene::Mist,
    }
}

async fn request<T: DeserializeOwned>(
    url: String,
    key: HeaderValue,
    params: &[(&str, &str)],
) -> Result<T, String> {
    let failed = |_| API_ERROR.to_owned();
    client()
        .get(url)
        .header("X-QW-Api-Key", key)
        .query(params)
        .send()
        .await
        .map_err(failed)?
        .error_for_status()
        .map_err(failed)?
        .json()
        .await
        .map_err(failed)
}

pub async fn fetch(config: &AppConfig) -> Result<WeatherSnapshot, String> {
    let host = host(&config.qweather_host)?;
    let key = credentials(&config.qweather_key_encrypted)?;
    let coords = format!("{:.4}/{:.4}", config.city.lat, config.city.lon);
    let location = format!("{:.2},{:.2}", config.city.lon, config.city.lat);
    let weather_params = [("location", location.as_str()), ("lang", "zh")];
    let (current, daily, air) = tokio::join!(
        request::<CurrentResponse>(
            format!("https://{host}/v7/weather/now"),
            key.clone(),
            &weather_params
        ),
        request::<DailyResponse>(
            format!("https://{host}/v7/weather/3d"),
            key.clone(),
            &weather_params
        ),
        request::<Air>(
            format!("https://{host}/airquality/v1/current/{coords}"),
            key,
            &[("lang", "zh")]
        ),
    );
    snapshot(&config.city, current?, daily?, air.ok())
}

fn number(value: &str) -> Result<f64, String> {
    value
        .parse::<f64>()
        .ok()
        .filter(|value| value.is_finite())
        .ok_or_else(|| API_ERROR.to_owned())
}

fn snapshot(
    city: &CityLocation,
    current: CurrentResponse,
    daily: DailyResponse,
    air: Option<Air>,
) -> Result<WeatherSnapshot, String> {
    if current.code != "200" || daily.code != "200" {
        return Err(API_ERROR.into());
    }
    let current = current.now.ok_or(API_ERROR)?;
    let date = current.obs_time.get(..10);
    let day = daily
        .daily
        .iter()
        .find(|day| Some(day.fx_date.as_str()) == date)
        .or_else(|| daily.daily.first())
        .ok_or(API_ERROR)?;
    let humidity = number(&current.humidity)?;
    if !(0.0..=100.0).contains(&humidity) {
        return Err(API_ERROR.into());
    }
    let air = air.and_then(|data| {
        data.indexes
            .into_iter()
            .filter(|row| row.aqi.is_some() && row.code != "qaqi")
            .min_by_key(|row| match row.code.as_str() {
                "cn-mee" => 0,
                "us-epa" => 1,
                _ => 2,
            })
    });
    let days = daily
        .daily
        .iter()
        .take(3)
        .filter_map(|day| {
            Some(ForecastDay {
                date: day.fx_date.parse().ok()?,
                scene: day.icon_day.as_deref().map(|code| scene(code, true)),
                weather_text: day
                    .text_day
                    .as_deref()
                    .filter(|text| !text.is_empty())
                    .map(str::to_owned),
                temp_min: number(day.temp_min.as_deref()?).ok()?,
                temp_max: number(day.temp_max.as_deref()?).ok()?,
            })
        })
        .collect();
    Ok(WeatherSnapshot {
        scene: scene(&current.icon, day_at(&current, day)),
        temp: number(&current.temp)?,
        feels_like: number(&current.feels_like)?,
        humidity,
        temp_min: number(day.temp_min.as_deref().ok_or(API_ERROR)?)?,
        temp_max: number(day.temp_max.as_deref().ok_or(API_ERROR)?)?,
        aqi: air.as_ref().and_then(|row| row.aqi),
        aqi_level: air.map(|row| row.category),
        weather_text: current.text,
        forecast: Some(WeatherForecast {
            utc_offset_seconds: observation_time(&current.obs_time)
                .map(|time| time.offset().local_minus_utc()),
            days,
        }),
        is_stale: false,
        fetched_at: Utc::now().timestamp(),
        city_key: city.key(),
        source: "qweather".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dpapi_round_trip_and_safe_origin() {
        let ciphertext = protect_key("test-value-only").unwrap();
        assert!(!ciphertext.contains("test-value-only"));
        assert_eq!(credentials(&ciphertext).unwrap(), "test-value-only");
        assert!(credentials("corrupt").is_err());
        assert_eq!(
            host("https://example.qweatherapi.com/").unwrap(),
            "example.qweatherapi.com"
        );
        assert!(host("https://example.qweatherapi.com@other.test/").is_err());
    }
    const NOW: &str = r#"{"code":"200","now":{"obsTime":"2026-11-26T20:00+08:00","temp":"14","feelsLike":"12","humidity":"78","icon":"100","text":"晴"}}"#;
    const DAYS: &str = r#"{"code":"200","daily":[
        {"fxDate":"2026-11-26","tempMin":"9","tempMax":"18","sunrise":"06:41","sunset":"16:48","iconDay":"100","textDay":"晴"},
        {"fxDate":"2026-11-27","tempMin":"2","tempMax":"9","iconDay":"302","textDay":"雷阵雨"},
        {"fxDate":"2026-11-28","tempMin":"-2","tempMax":"4","iconDay":"400","textDay":"小雪"}
    ]}"#;

    #[test]
    fn parses_v7_weather_and_v1_air_quality() {
        let air = r#"{"indexes":[{"code":"us-epa","category":"良","aqi":56},{"code":"cn-mee","category":"优","aqi":42}]}"#;
        let result = snapshot(
            &AppConfig::default().city,
            serde_json::from_str(NOW).unwrap(),
            serde_json::from_str(DAYS).unwrap(),
            Some(serde_json::from_str(air).unwrap()),
        )
        .unwrap();
        assert_eq!(result.scene, Scene::Starry);
        assert_eq!(
            (
                result.temp,
                result.feels_like,
                result.temp_min,
                result.temp_max,
                result.humidity
            ),
            (14.0, 12.0, 9.0, 18.0, 78.0)
        );
        assert_eq!(result.aqi, Some(42.0));
        let forecast = result.forecast.unwrap();
        assert_eq!(forecast.utc_offset_seconds, Some(28800));
        assert_eq!(forecast.days.len(), 3);
        assert_eq!(forecast.days[0].scene, Some(Scene::Sunny));
        assert_eq!(forecast.days[1].scene, Some(Scene::Storm));
        assert_eq!(forecast.days[2].date.to_string(), "2026-11-28");
        assert_eq!(forecast.days[2].weather_text.as_deref(), Some("小雪"));
        assert_eq!(
            (forecast.days[2].temp_min, forecast.days[2].temp_max),
            (-2.0, 4.0)
        );
    }

    #[test]
    fn skips_invalid_future_days_without_losing_live_weather() {
        let bad_day = DAYS.replace(r#""tempMin":"2""#, r#""tempMin":"-""#);
        let result = snapshot(
            &AppConfig::default().city,
            serde_json::from_str(NOW).unwrap(),
            serde_json::from_str(&bad_day).unwrap(),
            None,
        )
        .unwrap();
        assert_eq!(result.temp, 14.0);
        let forecast = result.forecast.unwrap();
        assert_eq!(forecast.days.len(), 2);
        assert_eq!(forecast.days[1].date.to_string(), "2026-11-28");
    }

    #[test]
    fn rejects_error_envelopes_and_out_of_range_humidity() {
        for response in [
            r#"{"code":"401"}"#.to_owned(),
            NOW.replace("\"78\"", "\"178\""),
        ] {
            assert!(snapshot(
                &AppConfig::default().city,
                serde_json::from_str(&response).unwrap(),
                serde_json::from_str(DAYS).unwrap(),
                None
            )
            .is_err());
        }
    }
}
