use super::{client, open_meteo};
use crate::commands::config::CityLocation;
use serde::Deserialize;
use std::{sync::OnceLock, time::Duration};

const IPIP_ENDPOINT: &str = "https://myip.ipip.net/json";
const PCONLINE_ENDPOINT: &str = "https://whois.pconline.com.cn/ipJson.jsp?json=true";
const IPSB_ENDPOINT: &str = "https://api.ip.sb/geoip";
const IPWHO_ENDPOINT: &str = "https://ipwho.is/?lang=zh-CN";
const IPAPI_ENDPOINT: &str = "https://ipapi.co/json/";
const TIMEOUT: Duration = Duration::from_secs(5);

const CN_LOCATIONS_RAW: &str = include_str!("../../../src/data/cnLocations.json");
const CP_GBK: u32 = 936;
const CN_SUFFIXES: &[&str] = &[
    "特别行政区",
    "维吾尔自治区",
    "回族自治区",
    "壮族自治区",
    "自治区",
    "自治州",
    "自治县",
    "新区",
    "地区",
    "省",
    "市",
    "区",
    "县",
    "盟",
];

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn MultiByteToWideChar(
        code_page: u32,
        dw_flags: u32,
        lp_multi_byte_str: *const u8,
        cb_multi_byte: i32,
        lp_wide_char_str: *mut u16,
        cch_wide_char: i32,
    ) -> i32;
}

fn direct_client() -> &'static reqwest::Client {
    static DIRECT: OnceLock<reqwest::Client> = OnceLock::new();
    DIRECT.get_or_init(|| {
        reqwest::Client::builder()
            .no_proxy()
            .timeout(TIMEOUT)
            .connect_timeout(Duration::from_secs(3))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .expect("initialize direct HTTP client")
    })
}

fn decode_gbk(bytes: &[u8]) -> Option<String> {
    if bytes.is_empty() {
        return Some(String::new());
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return Some(text.to_owned());
    }
    #[cfg(windows)]
    {
        let input_len = i32::try_from(bytes.len()).ok()?;
        let needed = unsafe {
            MultiByteToWideChar(
                CP_GBK,
                0,
                bytes.as_ptr(),
                input_len,
                std::ptr::null_mut(),
                0,
            )
        };
        if needed <= 0 {
            return None;
        }
        let mut wide = vec![0u16; needed as usize];
        let written = unsafe {
            MultiByteToWideChar(
                CP_GBK,
                0,
                bytes.as_ptr(),
                input_len,
                wide.as_mut_ptr(),
                needed,
            )
        };
        if written <= 0 {
            return None;
        }
        wide.truncate(written as usize);
        String::from_utf16(&wide).ok()
    }
    #[cfg(not(windows))]
    {
        None
    }
}

#[derive(Deserialize)]
struct RawCnDataset {
    provinces: Vec<String>,
    cities: Vec<(String, usize)>,
    places: Vec<(String, String, usize, f64, f64, u8)>,
}

struct CnPlace {
    location: CityLocation,
    name_norm: String,
    pinyin: String,
    province_norm: String,
    city_norm: String,
    is_city_level: bool,
}

fn strip_cn_suffix(raw: &str) -> String {
    let cleaned = raw.trim().to_lowercase();
    if cleaned.chars().count() <= 1 {
        return cleaned;
    }
    for suffix in CN_SUFFIXES {
        if let Some(stripped) = cleaned.strip_suffix(suffix) {
            if !stripped.is_empty() {
                return stripped.to_owned();
            }
        }
    }
    cleaned
}

fn normalize_latin(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric())
        .collect()
}

fn is_meaningful(raw: &str) -> bool {
    let trimmed = raw.trim();
    !trimmed.is_empty()
        && !matches!(
            trimmed,
            "内网IP" | "局域网" | "保留地址" | "未知" | "本机地址" | "XX" | "0" | "null" | "None"
        )
}

fn cn_catalog() -> &'static [CnPlace] {
    static CATALOG: OnceLock<Vec<CnPlace>> = OnceLock::new();
    CATALOG.get_or_init(|| {
        let dataset: RawCnDataset =
            serde_json::from_str(CN_LOCATIONS_RAW).expect("parse bundled cnLocations.json");
        dataset
            .places
            .into_iter()
            .filter_map(|(name, pinyin, city_idx, lat, lon, city_flag)| {
                let (city, province_idx) = dataset.cities.get(city_idx)?;
                let province = dataset.provinces.get(*province_idx)?;
                let region = if province == city {
                    province.clone()
                } else {
                    format!("{province} · {city}")
                };
                let location = CityLocation {
                    name: name.clone(),
                    region,
                    lat,
                    lon,
                };
                location.validate().ok()?;
                Some(CnPlace {
                    name_norm: strip_cn_suffix(&name),
                    pinyin: normalize_latin(&pinyin),
                    province_norm: strip_cn_suffix(province),
                    city_norm: strip_cn_suffix(city),
                    is_city_level: city_flag == 1,
                    location,
                })
            })
            .collect()
    })
}

fn matches_name(place: &CnPlace, raw: &str) -> bool {
    let norm = strip_cn_suffix(raw);
    if norm.is_empty() {
        return false;
    }
    if place.name_norm == norm {
        return true;
    }
    let latin = normalize_latin(raw);
    !latin.is_empty() && place.pinyin == latin
}

fn matches_province(place: &CnPlace, raw: &str) -> bool {
    let norm = strip_cn_suffix(raw);
    !norm.is_empty() && place.province_norm == norm
}

fn matches_city(place: &CnPlace, raw: &str) -> bool {
    let norm = strip_cn_suffix(raw);
    if norm.is_empty() {
        return false;
    }
    if place.city_norm == norm {
        return true;
    }
    let latin = normalize_latin(raw);
    place.is_city_level && !latin.is_empty() && place.pinyin == latin
}

fn resolve_cn_by_names(province: &str, city: &str, district: &str) -> Option<CityLocation> {
    let catalog = cn_catalog();
    let province = if is_meaningful(province) { province.trim() } else { "" };
    let city = if is_meaningful(city) { city.trim() } else { "" };
    let district = if is_meaningful(district) { district.trim() } else { "" };

    if !district.is_empty() {
        if let Some(found) = catalog.iter().find(|place| {
            matches_name(place, district)
                && (city.is_empty() || matches_city(place, city))
                && (province.is_empty() || matches_province(place, province))
        }) {
            return Some(found.location.clone());
        }
    }

    if !city.is_empty() {
        if let Some(found) = catalog.iter().find(|place| {
            place.is_city_level
                && (matches_city(place, city) || matches_name(place, city))
                && (province.is_empty() || matches_province(place, province))
        }) {
            return Some(found.location.clone());
        }
        if let Some(found) = catalog.iter().find(|place| {
            (matches_name(place, city) || matches_city(place, city))
                && (province.is_empty() || matches_province(place, province))
        }) {
            return Some(found.location.clone());
        }
    }

    if !province.is_empty() {
        if let Some(found) = catalog.iter().find(|place| {
            place.is_city_level && matches_province(place, province) && matches_city(place, province)
        }) {
            return Some(found.location.clone());
        }
    }

    None
}

fn resolve_cn_by_coords(lat: f64, lon: f64) -> Option<CityLocation> {
    let mut best: Option<(&CnPlace, f64)> = None;
    for place in cn_catalog() {
        let dist = haversine_km(lat, lon, place.location.lat, place.location.lon);
        if dist <= 35.0 {
            let prefers = match best {
                None => true,
                Some((current, current_dist)) => {
                    if place.is_city_level && !current.is_city_level && dist <= current_dist + 8.0 {
                        true
                    } else if !place.is_city_level && current.is_city_level && current_dist <= dist + 8.0 {
                        false
                    } else {
                        dist < current_dist
                    }
                }
            };
            if prefers {
                best = Some((place, dist));
            }
        }
    }
    best.map(|(place, _)| place.location.clone())
}

pub fn distance_km(a: &CityLocation, b: &CityLocation) -> f64 {
    haversine_km(a.lat, a.lon, b.lat, b.lon)
}

fn haversine_km(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let earth_radius_km = 6371.0_f64;
    let d_lat = (lat2 - lat1).to_radians();
    let d_lon = (lon2 - lon1).to_radians();
    let a = (d_lat / 2.0).sin().powi(2)
        + lat1.to_radians().cos() * lat2.to_radians().cos() * (d_lon / 2.0).sin().powi(2);
    2.0 * earth_radius_km * a.sqrt().min(1.0).asin()
}

fn normalize_global_city(
    city: String,
    region: String,
    country_code: Option<&str>,
    lat: f64,
    lon: f64,
) -> Option<CityLocation> {
    let is_cn = matches!(
        country_code.map(str::to_uppercase).as_deref(),
        Some("CN" | "HK" | "MO" | "TW")
    );
    if is_cn {
        if let Some(resolved) = resolve_cn_by_names(&region, &city, "")
            .or_else(|| resolve_cn_by_names("", &city, ""))
        {
            return Some(resolved);
        }
        if let Some(resolved) = resolve_cn_by_coords(lat, lon) {
            return Some(resolved);
        }
    } else if let Some(resolved) = resolve_cn_by_names(&region, &city, "") {
        return Some(resolved);
    }

    let fallback = CityLocation {
        name: city.trim().to_owned(),
        region: region.trim().to_owned(),
        lat,
        lon,
    };
    fallback.validate().ok()?;
    Some(fallback)
}

#[derive(Deserialize)]
struct IpipResponse {
    ret: Option<String>,
    data: Option<IpipData>,
}

#[derive(Deserialize)]
struct IpipData {
    #[serde(default)]
    location: Vec<String>,
}

fn parse_ipip_location(payload: &str) -> Option<(String, String, String, String)> {
    let parsed: IpipResponse = serde_json::from_str(payload).ok()?;
    if parsed.ret.as_deref() != Some("ok") {
        return None;
    }
    let items = parsed.data?.location;
    let country = items.first().map(String::as_str).unwrap_or_default().trim();
    let province = items.get(1).map(String::as_str).unwrap_or_default().trim();
    let city = items.get(2).map(String::as_str).unwrap_or_default().trim();
    let district = items.get(3).map(String::as_str).unwrap_or_default().trim();
    if !is_meaningful(province) && !is_meaningful(city) {
        return None;
    }
    Some((
        country.to_owned(),
        province.to_owned(),
        city.to_owned(),
        district.to_owned(),
    ))
}

#[derive(Deserialize)]
struct PcOnlineResponse {
    #[serde(default)]
    pro: String,
    #[serde(default)]
    city: String,
    #[serde(default)]
    region: String,
    #[serde(default)]
    err: String,
}

fn parse_pconline_location(bytes: &[u8]) -> Option<(String, String, String)> {
    let text = decode_gbk(bytes)?;
    let parsed: PcOnlineResponse = serde_json::from_str(text.trim()).ok()?;
    if !parsed.err.trim().is_empty() {
        return None;
    }
    let province = parsed.pro.trim();
    let city = parsed.city.trim();
    let district = parsed.region.trim();
    if !is_meaningful(province) && !is_meaningful(city) {
        return None;
    }
    Some((province.to_owned(), city.to_owned(), district.to_owned()))
}

async fn resolve_named_location(
    province: &str,
    city: &str,
    district: &str,
) -> Option<CityLocation> {
    if let Some(found) = resolve_cn_by_names(province, city, district) {
        return Some(found);
    }
    let query = [district, city, province]
        .into_iter()
        .find(|part| is_meaningful(part))?;
    let results = open_meteo::search(query).await.ok()?;
    results.into_iter().next()
}

async fn fetch_ipip(http: &reqwest::Client) -> Option<CityLocation> {
    let text = http
        .get(IPIP_ENDPOINT)
        .timeout(TIMEOUT)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .text()
        .await
        .ok()?;
    let (country, province, city, district) = parse_ipip_location(&text)?;
    if !country.is_empty() && !matches!(country.as_str(), "中国" | "China" | "CN") {
        let query = if is_meaningful(&city) {
            city.as_str()
        } else {
            province.as_str()
        };
        if is_meaningful(query) {
            if let Ok(found) = open_meteo::search(query).await {
                if let Some(first) = found.into_iter().next() {
                    return Some(first);
                }
            }
        }
        return None;
    }
    resolve_named_location(&province, &city, &district).await
}

async fn fetch_pconline(http: &reqwest::Client) -> Option<CityLocation> {
    let bytes = http
        .get(PCONLINE_ENDPOINT)
        .timeout(TIMEOUT)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .bytes()
        .await
        .ok()?;
    let (province, city, district) = parse_pconline_location(&bytes)?;
    resolve_named_location(&province, &city, &district).await
}

#[derive(Deserialize)]
struct GlobalIpPlace {
    success: Option<bool>,
    error: Option<bool>,
    city: Option<String>,
    region: Option<String>,
    country_code: Option<String>,
    latitude: Option<f64>,
    longitude: Option<f64>,
}

async fn fetch_global(http: &reqwest::Client, endpoint: &str) -> Option<CityLocation> {
    let place = http
        .get(endpoint)
        .timeout(TIMEOUT)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?
        .json::<GlobalIpPlace>()
        .await
        .ok()?;
    if place.success == Some(false) || place.error == Some(true) {
        return None;
    }
    let city = place.city?;
    let lat = place.latitude?;
    let lon = place.longitude?;
    normalize_global_city(
        city,
        place.region.unwrap_or_default(),
        place.country_code.as_deref(),
        lat,
        lon,
    )
}

fn has_env_proxy() -> bool {
    ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"]
        .into_iter()
        .any(|key| std::env::var_os(key).is_some_and(|val| !val.is_empty()))
}

pub async fn locate() -> Result<CityLocation, String> {
    let direct = direct_client();
    if let Some(city) = fetch_ipip(direct).await {
        return Ok(city);
    }
    if let Some(city) = fetch_pconline(direct).await {
        return Ok(city);
    }

    let proxied = client();
    if has_env_proxy() {
        if let Some(city) = fetch_ipip(proxied).await {
            return Ok(city);
        }
        if let Some(city) = fetch_pconline(proxied).await {
            return Ok(city);
        }
    }

    for endpoint in [IPWHO_ENDPOINT, IPAPI_ENDPOINT, IPSB_ENDPOINT] {
        if let Some(city) = fetch_global(proxied, endpoint).await {
            return Ok(city);
        }
    }

    Err("自动定位不可用，请搜索或选择常用城市".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ipip_and_resolves_prefecture_city() {
        let raw = r#"{"ret":"ok","data":{"ip":"171.12.26.97","location":["中国","河南","郑州","","电信"]}}"#;
        let (country, province, city, district) = parse_ipip_location(raw).unwrap();
        assert_eq!(country, "中国");
        let resolved = resolve_cn_by_names(&province, &city, &district).unwrap();
        assert_eq!(resolved.name, "郑州");
        assert_eq!(resolved.region, "河南省 · 郑州市");
    }

    #[test]
    fn resolves_municipality_and_district_entries() {
        let bj = resolve_cn_by_names("北京市", "北京市", "").unwrap();
        assert_eq!(bj.name, "北京");
        assert_eq!(bj.region, "北京市");

        let lankao = resolve_cn_by_names("河南省", "开封市", "兰考县").unwrap();
        assert_eq!(lankao.name, "兰考");
        assert_eq!(lankao.region, "河南省 · 开封市");
    }

    #[test]
    fn normalizes_english_cn_city_from_global_provider() {
        let resolved = normalize_global_city(
            "Zhengzhou".into(),
            "Henan".into(),
            Some("CN"),
            34.75,
            113.62,
        )
        .unwrap();
        assert_eq!(resolved.name, "郑州");
        assert_eq!(resolved.region, "河南省 · 郑州市");

        let overseas = normalize_global_city(
            "Tokyo".into(),
            "Tokyo".into(),
            Some("JP"),
            35.68,
            139.76,
        )
        .unwrap();
        assert_eq!(overseas.name, "Tokyo");
        assert_eq!(overseas.region, "Tokyo");
    }

    #[test]
    fn rejects_private_lan_placeholders() {
        let raw = r#"{"ret":"ok","data":{"ip":"192.168.1.1","location":["局域网","局域网","","",""]}}"#;
        assert!(parse_ipip_location(raw).is_none());
    }

    #[cfg(windows)]
    #[test]
    fn decodes_gbk_pconline_response() {
        // {"pro":"河南省","city":"郑州市","region":"","err":""}
        let mut bytes = Vec::new();
        bytes.extend_from_slice(br#"{"pro":""#);
        bytes.extend_from_slice(&[0xBA, 0xD3, 0xC4, 0xCF, 0xCA, 0xA1]); // 河南省
        bytes.extend_from_slice(br#"","city":""#);
        bytes.extend_from_slice(&[0xD6, 0xA3, 0xD6, 0xDD, 0xCA, 0xD0]); // 郑州市
        bytes.extend_from_slice(br#"","region":"","err":""}"#);

        let (province, city, district) = parse_pconline_location(&bytes).unwrap();
        assert_eq!(province, "河南省");
        assert_eq!(city, "郑州市");
        assert!(district.is_empty());

        let resolved = resolve_cn_by_names(&province, &city, &district).unwrap();
        assert_eq!(resolved.name, "郑州");
        assert_eq!(resolved.region, "河南省 · 郑州市");
    }

    #[test]
    fn computes_haversine_distance_between_cities() {
        let zhengzhou = resolve_cn_by_names("河南", "郑州", "").unwrap();
        let lankao = resolve_cn_by_names("河南", "开封", "兰考").unwrap();
        let km = distance_km(&zhengzhou, &lankao);
        assert!(km > 80.0 && km < 150.0, "unexpected distance: {km}");
    }

    #[tokio::test]
    #[ignore = "requires live network access"]
    async fn live_ip_geolocate_returns_valid_city() {
        let city = locate().await.expect("live IP geolocation should succeed");
        city.validate().expect("located city should be valid");
        println!(
            "live located: {} | {} | ({:.3}, {:.3})",
            city.name, city.region, city.lat, city.lon
        );
    }
}
