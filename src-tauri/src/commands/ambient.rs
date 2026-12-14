use crate::storage::{
    config::{read_json, write_bytes, write_json},
    db::Database,
};
use base64::{engine::general_purpose::STANDARD as BASE64, Engine as _};
use chrono::Utc;
use rusqlite::{params, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::HashSet,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
    sync::OnceLock,
    time::Duration,
};
use tauri::State;
use uuid::Uuid;

const BING_CACHE_TTL_SECS: i64 = 6 * 3600;
const BING_CACHE_VERSION: u8 = 2;
const BING_MAX_ITEMS: usize = 15;
const MAX_WALLPAPER_BYTES: usize = 4 * 1024 * 1024;
const BING_HOST: &str = "https://cn.bing.com";
const HITOKOTO_URLS: &[&str] = &[
    "https://v1.hitokoto.cn/?c=d&c=i&c=k&max_length=34",
    "https://international.v1.hitokoto.cn/?c=d&c=i&c=k&max_length=34",
];
const JINRISHICI_TOKEN_URL: &str = "https://v2.jinrishici.com/token";
const JINRISHICI_SENTENCE_URL: &str = "https://v2.jinrishici.com/sentence";

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .connect_timeout(Duration::from_secs(4))
            .user_agent("LumiDesk/2.0 (Windows Desktop)")
            .redirect(reqwest::redirect::Policy::limited(2))
            .build()
            .expect("initialize ambient HTTP client")
    })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BingWallpaperMeta {
    pub id: String,
    pub title: String,
    pub credit: String,
    pub start_date: String,
    pub file_name: String,
    #[serde(default)]
    pub scene: Option<String>,
    #[serde(default)]
    pub image_url: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BingCacheIndex {
    #[serde(default)]
    version: u8,
    fetched_at: i64,
    items: Vec<BingWallpaperMeta>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteWallpaper {
    pub id: String,
    pub source: String,
    pub title: String,
    pub credit: Option<String>,
    pub scene: Option<String>,
    pub file_name: Option<String>,
    pub asset_key: Option<String>,
    pub created_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteWallpaperInput {
    pub id: String,
    pub source: String,
    pub title: String,
    pub credit: Option<String>,
    pub scene: Option<String>,
    pub asset_key: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleFavoriteWallpaperResult {
    pub favorited: bool,
    pub items: Vec<FavoriteWallpaper>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineQuote {
    pub text: String,
    pub author: Option<String>,
    pub source: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteQuote {
    pub id: String,
    pub text: String,
    pub author: Option<String>,
    pub source: String,
    pub scene: Option<String>,
    pub created_at: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FavoriteQuoteInput {
    pub text: String,
    pub author: Option<String>,
    pub source: String,
    pub scene: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToggleFavoriteQuoteResult {
    pub favorited: bool,
    pub items: Vec<FavoriteQuote>,
}

fn wallpapers_root(db: &Database) -> PathBuf {
    db.root.join("wallpapers")
}

fn bing_dir(db: &Database) -> PathBuf {
    wallpapers_root(db).join("bing")
}

fn favorites_dir(db: &Database) -> PathBuf {
    wallpapers_root(db).join("favorites")
}

fn bing_index_path(db: &Database) -> PathBuf {
    bing_dir(db).join("index.json")
}

fn jinrishici_token_path(db: &Database) -> PathBuf {
    wallpapers_root(db).join("jinrishici.token")
}

fn is_safe_file_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 96
        && !name.contains("..")
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b'.'))
}

fn is_safe_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 128
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-' | b':'))
}

fn detect_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.len() >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF {
        Some("image/jpeg")
    } else if bytes.len() >= 8 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" {
        Some("image/png")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

fn bytes_to_data_url(bytes: &[u8]) -> Result<String, String> {
    let mime = detect_image_mime(bytes).ok_or("图片数据格式无效")?;
    Ok(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

fn short_hash(input: &str) -> String {
    let digest = Sha256::digest(input.as_bytes());
    digest[..6].iter().map(|b| format!("{b:02x}")).collect()
}

fn allowed_bing_url(url: &str) -> bool {
    url.starts_with("https://cn.bing.com/") || url.starts_with("https://www.bing.com/")
}

#[derive(Deserialize)]
struct BingArchiveResponse {
    #[serde(default)]
    images: Vec<BingArchiveImage>,
}

#[derive(Deserialize)]
struct BingArchiveImage {
    #[serde(default)]
    startdate: String,
    #[serde(default)]
    url: String,
    #[serde(default)]
    urlbase: String,
    #[serde(default)]
    title: String,
    #[serde(default)]
    copyright: String,
}

const NON_SCENIC_TERMS: &[&str] = &[
    // 精确动物、鸟类、海洋生物、昆虫词组（避免单字误杀地名如“喜马拉雅”“马耳他”）
    "观鸟", "候鸟", "飞鸟", "水鸟", "海鸟", "小鸟", "朱顶雀", "红雀", "麻雀", "山雀", "猫头鹰", "海鹦", "企鹅", "天鹅", "丹顶鹤",
    "火烈鸟", "鹦鹉", "蜂鸟", "翠鸟", "啄木鸟", "苍鹭", "白鹭", "鹈鹕", "海鸥", "信天翁", "野鸭", "鸳鸯", "孔雀", "老鹰", "金雕",
    "猎豹", "雪豹", "花豹", "美洲豹", "老虎", "东北虎", "孟加拉虎", "狮子", "北极熊", "棕熊", "黑熊", "大熊猫", "小熊猫", "考拉",
    "袋鼠", "狐狸", "北极狐", "赤狐", "灰狼", "野狼", "黇鹿", "麋鹿", "驯鹿", "梅花鹿", "驼鹿", "羚羊", "冰岛马", "野马", "矮种马",
    "斑马", "大象", "非洲象", "长颈鹿", "犀牛", "河马", "猩猩", "猕猴", "金丝猴", "松鼠", "水獭", "海獭", "刺猬", "野兔",
    "海豹", "海狮", "海象", "座头鲸", "虎鲸", "蓝鲸", "海豚", "海龟", "树蛙", "青蛙", "变色龙", "蜥蜴", "蝴蝶", "蜜蜂", "蜻蜓",
    "甲虫", "瓢虫", "蜘蛛", "水母", "章鱼", "小丑鱼", "热带鱼", "幼崽", "野生动物", "栖息在",
    // 单株花卉/盆栽/静物/人物特写
    "一品红", "植株", "花瓣", "花蕊", "多肉植物", "盆栽", "雕塑", "壁画", "人像", "肖像", "舞者", "节日宠儿",
    // 英文 urlbase 常见野生动物与花朵主题词
    "bird", "owl", "eagle", "hawk", "robin", "finch", "puffin", "penguin", "carduelis", "flamingo", "heron", "swan", "duck",
    "cheetah", "leopard", "tiger", "lion", "bear", "wolf", "fox", "deer", "elk", "moose", "reindeer", "horse", "pony", "fourgait",
    "zebra", "elephant", "giraffe", "rhino", "monkey", "gorilla", "panda", "koala", "kangaroo", "rabbit", "squirrel", "otter", "seal",
    "whale", "dolphin", "turtle", "frog", "lizard", "butterfly", "bee", "insect", "beetle", "jellyfish", "fish", "wildlife", "cub",
    "poinsettia", "petal", "portrait",
];

const SCENIC_POSITIVE_TERMS: &[&str] = &[
    "山", "峰", "岳", "岭", "峡", "谷", "湖", "海", "湾", "洋", "岛", "半岛", "河", "江", "溪", "运河", "瀑布", "滩", "海岸",
    "林", "森林", "松林", "红树林", "草原", "高原", "沙漠", "冰川", "雪景", "雪境", "极光", "云海", "晨雾", "雾", "雨", "彩虹",
    "日出", "日落", "黎明", "黄昏", "晚霞", "朝霞", "星空", "银河", "月", "全景", "风光", "风景", "名城", "古城", "城堡", "神庙", "公园",
    "mountain", "peak", "valley", "canyon", "lake", "sea", "ocean", "bay", "island", "river", "waterfall", "beach", "coast",
    "forest", "woods", "mangrove", "glacier", "snow", "winter", "aurora", "northernlights", "mist", "fog", "rain", "storm",
    "sunrise", "sunset", "dawn", "dusk", "starry", "milkyway", "panorama", "landscape", "skye", "danube", "trek", "temple",
];

fn is_scenic_bing_item(title: &str, copyright: &str, urlbase: &str) -> bool {
    let combined = format!("{title} {copyright} {urlbase}").to_lowercase();
    if NON_SCENIC_TERMS.iter().any(|term| combined.contains(term)) {
        return false;
    }
    if combined.contains("nature picture library") && !SCENIC_POSITIVE_TERMS.iter().any(|term| combined.contains(term)) {
        return false;
    }
    SCENIC_POSITIVE_TERMS.iter().any(|term| combined.contains(term))
}

fn infer_bing_scene(title: &str, copyright: &str, urlbase: &str) -> Option<String> {
    let combined = format!("{title} {copyright} {urlbase}").to_lowercase();
    if ["雪", "冰川", "冬日", "雪景", "雪境", "初雪", "霜", "snow", "winter", "glacier", "frost", "lapland", "daxue"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("snow".into());
    }
    if ["雷", "风暴", "暴风雨", "乌云", "闪电", "storm", "thunder", "lightning"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("storm".into());
    }
    if ["雨", "细雨", "烟雨", "雨林", "瀑布", "rain", "drizzle", "monsoon", "waterfall"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("rain".into());
    }
    if ["雾", "晨雾", "薄雾", "云海", "迷雾", "mist", "fog", "haze"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("mist".into());
    }
    if ["极光", "星", "银河", "夜", "月色", "夜景", "aurora", "night", "starry", "milkyway", "moon"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("starry".into());
    }
    if ["晴", "日出", "日落", "黎明", "夕阳", "阳光", "金色", "蓝天", "海滩", "山", "湖", "河", "岛", "sunrise", "sunset", "dawn", "golden", "sunny", "skye", "danube", "beach", "mountain", "valley", "mangrove"]
        .iter()
        .any(|k| combined.contains(k))
    {
        return Some("sunny".into());
    }
    None
}

fn parse_bing_images(response: BingArchiveResponse) -> Vec<BingWallpaperMeta> {
    let mut results = Vec::new();
    for item in response.images {
        let start_date: String = item
            .startdate
            .chars()
            .filter(|ch| ch.is_ascii_digit())
            .take(8)
            .collect();
        let relative = if !item.urlbase.is_empty() && item.urlbase.starts_with('/') {
            format!("{}_1366x768.jpg", item.urlbase)
        } else if item.url.starts_with('/') {
            item.url.clone()
        } else {
            continue;
        };
        let image_url = format!("{BING_HOST}{relative}");
        if !allowed_bing_url(&image_url) {
            continue;
        }
        let title = if item.title.trim().is_empty() {
            item.copyright
                .split('(')
                .next()
                .unwrap_or("必应风景精选")
                .trim()
                .to_owned()
        } else {
            item.title.trim().to_owned()
        };
        let credit = item.copyright.trim().to_owned();
        if !is_scenic_bing_item(&title, &credit, &item.urlbase) {
            continue;
        }
        let scene = infer_bing_scene(&title, &credit, &item.urlbase);
        let hash = short_hash(&image_url);
        let date_part = if start_date.is_empty() {
            "today".to_owned()
        } else {
            start_date
        };
        let id = format!("bing-{date_part}-{hash}");
        let file_name = format!("{date_part}_{hash}.jpg");
        results.push(BingWallpaperMeta {
            id,
            title: if title.is_empty() {
                "必应风景精选".into()
            } else {
                title
            },
            credit,
            start_date: date_part,
            file_name,
            scene,
            image_url,
        });
    }
    results
}

fn prune_bing_files(dir: &Path, keep: &[BingWallpaperMeta]) {
    let keep_names: HashSet<&str> = keep.iter().map(|item| item.file_name.as_str()).collect();
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if name == "index.json" || name.starts_with(".lumidesk-") {
            continue;
        }
        if !keep_names.contains(name) {
            let _ = fs::remove_file(path);
        }
    }
}

async fn download_image_bytes(url: &str) -> Result<Vec<u8>, String> {
    if !allowed_bing_url(url) {
        return Err("不支持的壁纸来源地址".into());
    }
    let response = client()
        .get(url)
        .send()
        .await
        .map_err(|_| "必应壁纸下载超时或网络不可用".to_owned())?;
    if !response.status().is_success() {
        return Err(format!("必应壁纸服务返回异常状态 {}", response.status()));
    }
    if response
        .content_length()
        .is_some_and(|len| len as usize > MAX_WALLPAPER_BYTES)
    {
        return Err("壁纸文件体积超出限制".into());
    }
    let bytes = response
        .bytes()
        .await
        .map_err(|_| "读取壁纸响应数据失败".to_owned())?;
    if bytes.is_empty() || bytes.len() > MAX_WALLPAPER_BYTES {
        return Err("壁纸文件体积异常".into());
    }
    if detect_image_mime(&bytes).is_none() {
        return Err("下载的壁纸格式无效".into());
    }
    Ok(bytes.to_vec())
}

async fn ensure_bing_file(dir: &Path, item: &BingWallpaperMeta) -> Result<Vec<u8>, String> {
    if !is_safe_file_name(&item.file_name) {
        return Err("壁纸缓存文件名无效".into());
    }
    let target = dir.join(&item.file_name);
    if let Ok(bytes) = fs::read(&target) {
        if detect_image_mime(&bytes).is_some() {
            return Ok(bytes);
        }
    }
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let bytes = download_image_bytes(&item.image_url).await?;
    write_bytes(&target, &bytes)?;
    Ok(bytes)
}

async fn fetch_bing_batch(idx: usize, count: usize) -> Result<Vec<BingWallpaperMeta>, String> {
    let url = format!("{BING_HOST}/HPImageArchive.aspx?format=js&idx={idx}&n={count}&mkt=zh-CN");
    let response = client()
        .get(&url)
        .send()
        .await
        .map_err(|_| "必应每日壁纸连接失败".to_owned())?;
    if !response.status().is_success() {
        return Err(format!("必应壁纸接口返回 {}", response.status()));
    }
    let parsed: BingArchiveResponse = response
        .json()
        .await
        .map_err(|_| "必应壁纸数据解析失败".to_owned())?;
    Ok(parse_bing_images(parsed))
}

fn blocked_wallpaper_ids(db: &Database) -> Result<HashSet<String>, String> {
    db.query(|conn| {
        let mut stmt = conn.prepare("SELECT id FROM blocked_wallpapers")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        let mut set = HashSet::new();
        for id in rows {
            set.insert(id?);
        }
        Ok(set)
    })
}

fn filter_blocked(items: Vec<BingWallpaperMeta>, blocked: &HashSet<String>) -> Vec<BingWallpaperMeta> {
    items
        .into_iter()
        .filter(|item| !blocked.contains(&item.id))
        .collect()
}

#[tauri::command]
pub async fn fetch_bing_wallpapers(
    db: State<'_, Database>,
    force: Option<bool>,
) -> Result<Vec<BingWallpaperMeta>, String> {
    let dir = bing_dir(&db);
    let index_path = bing_index_path(&db);
    let now = Utc::now().timestamp();
    let blocked = blocked_wallpaper_ids(&db)?;
    let cached = read_json::<BingCacheIndex>(&index_path).ok().flatten();
    if !force.unwrap_or(false) {
        if let Some(ref index) = cached {
            if index.version == BING_CACHE_VERSION
                && !index.items.is_empty()
                && now - index.fetched_at < BING_CACHE_TTL_SECS
            {
                return Ok(filter_blocked(index.items.clone(), &blocked));
            }
        }
    }

    let first = fetch_bing_batch(0, 8).await;
    let second = fetch_bing_batch(7, 8).await;
    let mut merged = Vec::new();
    let mut seen = HashSet::new();
    for batch in [first, second] {
        if let Ok(items) = batch {
            for item in items {
                if seen.insert(item.id.clone()) {
                    merged.push(item);
                }
            }
        }
    }

    if merged.is_empty() {
        if let Some(index) = cached {
            if index.version == BING_CACHE_VERSION && !index.items.is_empty() {
                return Ok(filter_blocked(index.items, &blocked));
            }
        }
        return Err("暂时无法获取必应风景壁纸，请稍后重试".into());
    }

    merged.truncate(BING_MAX_ITEMS);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    write_json(
        &index_path,
        &BingCacheIndex {
            version: BING_CACHE_VERSION,
            fetched_at: now,
            items: merged.clone(),
        },
    )?;
    prune_bing_files(&dir, &merged);

    let visible = filter_blocked(merged, &blocked);
    // 预热前 2 张图以便首次切换立即可用，其余按需懒缓存
    for item in visible.iter().take(2) {
        let _ = ensure_bing_file(&dir, item).await;
    }

    Ok(visible)
}

#[tauri::command]
pub fn block_wallpaper(db: State<'_, Database>, id: String) -> Result<Vec<FavoriteWallpaper>, String> {
    if !is_safe_id(&id) {
        return Err("壁纸标识无效".into());
    }
    let now = Utc::now().timestamp();
    let fav_file: Option<String> = db.query(|conn| {
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT OR IGNORE INTO blocked_wallpapers (id, created_at) VALUES (?1, ?2)",
            params![&id, now],
        )?;
        let existing: Option<Option<String>> = tx
            .query_row(
                "SELECT file_name FROM favorite_wallpapers WHERE id=?1",
                [&id],
                |row| row.get(0),
            )
            .optional()?;
        if existing.is_some() {
            tx.execute("DELETE FROM favorite_wallpapers WHERE id=?1", [&id])?;
        }
        tx.commit()?;
        Ok(existing.flatten())
    })?;
    if let Some(name) = fav_file {
        if is_safe_file_name(&name) {
            let _ = fs::remove_file(favorites_dir(&db).join(name));
        }
    }
    query_favorite_wallpapers(&db)
}

#[tauri::command]
pub async fn load_wallpaper_data(
    db: State<'_, Database>,
    id: String,
) -> Result<String, String> {
    if !is_safe_id(&id) {
        return Err("壁纸标识无效".into());
    }
    let fav_file: Option<String> = db.query(|conn| {
        conn.query_row(
            "SELECT file_name FROM favorite_wallpapers WHERE id=?1",
            [&id],
            |row| row.get(0),
        )
        .optional()
        .map(|opt| opt.flatten())
    })?;
    if let Some(file_name) = fav_file {
        if is_safe_file_name(&file_name) {
            let path = favorites_dir(&db).join(&file_name);
            if let Ok(bytes) = fs::read(&path) {
                return bytes_to_data_url(&bytes);
            }
        }
    }

    let dir = bing_dir(&db);
    let cached = read_json::<BingCacheIndex>(&bing_index_path(&db))
        .ok()
        .flatten();
    if let Some(index) = cached {
        if let Some(item) = index.items.iter().find(|entry| entry.id == id) {
            let bytes = ensure_bing_file(&dir, item).await?;
            return bytes_to_data_url(&bytes);
        }
    }
    Err("未找到对应壁纸缓存".into())
}

fn favorite_wallpaper_row(row: &Row<'_>) -> rusqlite::Result<FavoriteWallpaper> {
    Ok(FavoriteWallpaper {
        id: row.get(0)?,
        source: row.get(1)?,
        title: row.get(2)?,
        credit: row.get(3)?,
        scene: row.get(4)?,
        file_name: row.get(5)?,
        asset_key: row.get(6)?,
        created_at: row.get(7)?,
    })
}

fn query_favorite_wallpapers(db: &Database) -> Result<Vec<FavoriteWallpaper>, String> {
    db.query(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id,source,title,credit,scene,file_name,asset_key,created_at FROM favorite_wallpapers ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], favorite_wallpaper_row)?;
        rows.collect()
    })
}

#[tauri::command]
pub fn list_favorite_wallpapers(
    db: State<'_, Database>,
) -> Result<Vec<FavoriteWallpaper>, String> {
    query_favorite_wallpapers(&db)
}

#[tauri::command]
pub async fn toggle_favorite_wallpaper(
    db: State<'_, Database>,
    input: FavoriteWallpaperInput,
) -> Result<ToggleFavoriteWallpaperResult, String> {
    if !is_safe_id(&input.id) {
        return Err("壁纸标识无效".into());
    }
    if !matches!(input.source.as_str(), "builtin" | "bing") {
        return Err("壁纸来源类型无效".into());
    }
    let title = input.title.trim();
    if title.is_empty() || title.chars().count() > 160 {
        return Err("壁纸标题无效".into());
    }

    let existing: Option<Option<String>> = db.query(|conn| {
        conn.query_row(
            "SELECT file_name FROM favorite_wallpapers WHERE id=?1",
            [&input.id],
            |row| row.get(0),
        )
        .optional()
    })?;

    if let Some(file_name) = existing {
        db.query(|conn| conn.execute("DELETE FROM favorite_wallpapers WHERE id=?1", [&input.id]))?;
        if let Some(name) = file_name {
            if is_safe_file_name(&name) {
                let path = favorites_dir(&db).join(name);
                if let Err(err) = fs::remove_file(path) {
                    if err.kind() != ErrorKind::NotFound {
                        return Err(format!("清理已取消收藏的壁纸失败：{err}"));
                    }
                }
            }
        }
        return Ok(ToggleFavoriteWallpaperResult {
            favorited: false,
            items: query_favorite_wallpapers(&db)?,
        });
    }

    let mut saved_file_name: Option<String> = None;
    let mut asset_key: Option<String> = None;

    if input.source == "bing" {
        let index = read_json::<BingCacheIndex>(&bing_index_path(&db))
            .ok()
            .flatten()
            .ok_or("必应壁纸索引尚未就绪")?;
        let item = index
            .items
            .iter()
            .find(|entry| entry.id == input.id)
            .ok_or("未找到该必应壁纸记录")?;
        let bytes = ensure_bing_file(&bing_dir(&db), item).await?;
        let fav_dir = favorites_dir(&db);
        fs::create_dir_all(&fav_dir).map_err(|e| e.to_string())?;
        write_bytes(&fav_dir.join(&item.file_name), &bytes)?;
        saved_file_name = Some(item.file_name.clone());
    } else {
        let key = input
            .asset_key
            .as_deref()
            .map(str::trim)
            .filter(|v| !v.is_empty() && is_safe_id(v))
            .ok_or("内置壁纸键无效")?;
        asset_key = Some(key.to_owned());
    }

    let now = Utc::now().timestamp();
    let credit = input
        .credit
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    let scene = input
        .scene
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());

    db.query(|conn| {
        conn.execute(
            "INSERT INTO favorite_wallpapers (id,source,title,credit,scene,file_name,asset_key,created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            params![input.id, input.source, title, credit, scene, saved_file_name, asset_key, now],
        )
    })?;

    Ok(ToggleFavoriteWallpaperResult {
        favorited: true,
        items: query_favorite_wallpapers(&db)?,
    })
}

#[derive(Deserialize)]
struct HitokotoResponse {
    hitokoto: Option<String>,
    from: Option<String>,
    from_who: Option<String>,
}

fn parse_hitokoto(parsed: HitokotoResponse) -> Result<OnlineQuote, String> {
    let text = parsed
        .hitokoto
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.chars().count() <= 120)
        .ok_or("一言返回内容为空")?;
    let from = parsed
        .from
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    let who = parsed
        .from_who
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty());
    let author = match (who, from) {
        (Some(w), Some(f)) if w != f => Some(format!("{w} · 《{f}》")),
        (Some(w), _) => Some(w),
        (None, Some(f)) => Some(format!("《{f}》")),
        (None, None) => None,
    };
    Ok(OnlineQuote {
        text,
        author,
        source: "hitokoto".into(),
    })
}

#[derive(Deserialize)]
struct JinrishiciTokenResponse {
    data: Option<String>,
}

#[derive(Deserialize)]
struct JinrishiciSentenceResponse {
    data: Option<JinrishiciData>,
}

#[derive(Deserialize)]
struct JinrishiciData {
    content: Option<String>,
    origin: Option<JinrishiciOrigin>,
}

#[derive(Deserialize)]
struct JinrishiciOrigin {
    title: Option<String>,
    author: Option<String>,
}

fn parse_jinrishici(parsed: JinrishiciSentenceResponse) -> Result<OnlineQuote, String> {
    let data = parsed.data.ok_or("今日诗词返回数据为空")?;
    let text = data
        .content
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.chars().count() <= 120)
        .ok_or("今日诗词内容为空")?;
    let author = data.origin.and_then(|origin| {
        let writer = origin
            .author
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());
        let title = origin
            .title
            .map(|s| s.trim().to_owned())
            .filter(|s| !s.is_empty());
        match (writer, title) {
            (Some(w), Some(t)) => Some(format!("{w}《{t}》")),
            (Some(w), None) => Some(w),
            (None, Some(t)) => Some(format!("《{t}》")),
            (None, None) => None,
        }
    });
    Ok(OnlineQuote {
        text,
        author,
        source: "jinrishici".into(),
    })
}

async fn load_or_fetch_jinrishici_token(db: &Database) -> Result<String, String> {
    let token_path = jinrishici_token_path(db);
    if let Ok(saved) = fs::read_to_string(&token_path) {
        let trimmed = saved.trim();
        if !trimmed.is_empty() && trimmed.len() <= 256 {
            return Ok(trimmed.to_owned());
        }
    }
    let response = client()
        .get(JINRISHICI_TOKEN_URL)
        .send()
        .await
        .map_err(|_| "今日诗词令牌获取失败".to_owned())?;
    if !response.status().is_success() {
        return Err(format!("今日诗词令牌接口异常 {}", response.status()));
    }
    let parsed: JinrishiciTokenResponse = response
        .json()
        .await
        .map_err(|_| "今日诗词令牌解析失败".to_owned())?;
    let token = parsed
        .data
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.len() <= 256)
        .ok_or("今日诗词令牌无效")?;
    let _ = fs::create_dir_all(wallpapers_root(db));
    let _ = write_bytes(&token_path, token.as_bytes());
    Ok(token)
}

#[tauri::command]
pub async fn fetch_online_quote(
    db: State<'_, Database>,
    source: String,
) -> Result<OnlineQuote, String> {
    match source.as_str() {
        "hitokoto" => {
            let mut last_error = "一言接口暂不可用".to_owned();
            for url in HITOKOTO_URLS {
                match client().get(*url).send().await {
                    Ok(response) if response.status().is_success() => {
                        if let Ok(parsed) = response.json::<HitokotoResponse>().await {
                            if let Ok(quote) = parse_hitokoto(parsed) {
                                return Ok(quote);
                            }
                        }
                        last_error = "一言响应解析失败".to_owned();
                    }
                    Ok(response) => {
                        last_error = format!("一言接口返回 {}", response.status());
                    }
                    Err(_) => {
                        last_error = "一言接口连接失败".to_owned();
                    }
                }
            }
            Err(last_error)
        }
        "jinrishici" => {
            let token = load_or_fetch_jinrishici_token(&db).await?;
            let response = client()
                .get(JINRISHICI_SENTENCE_URL)
                .header("X-User-Token", token)
                .send()
                .await
                .map_err(|_| "今日诗词接口暂不可用".to_owned())?;
            if !response.status().is_success() {
                return Err(format!("今日诗词接口返回 {}", response.status()));
            }
            let parsed: JinrishiciSentenceResponse = response
                .json()
                .await
                .map_err(|_| "今日诗词响应解析失败".to_owned())?;
            parse_jinrishici(parsed)
        }
        _ => Err("不支持的语句来源".into()),
    }
}

fn favorite_quote_row(row: &Row<'_>) -> rusqlite::Result<FavoriteQuote> {
    Ok(FavoriteQuote {
        id: row.get(0)?,
        text: row.get(1)?,
        author: row.get(2)?,
        source: row.get(3)?,
        scene: row.get(4)?,
        created_at: row.get(5)?,
    })
}

fn query_favorite_quotes(db: &Database) -> Result<Vec<FavoriteQuote>, String> {
    db.query(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id,text,author,source,scene,created_at FROM favorite_quotes ORDER BY created_at DESC",
        )?;
        let rows = stmt.query_map([], favorite_quote_row)?;
        rows.collect()
    })
}

fn toggle_quote_in_db(
    db: &Database,
    input: FavoriteQuoteInput,
) -> Result<ToggleFavoriteQuoteResult, String> {
    let text = input.text.trim();
    if text.is_empty() || text.chars().count() > 200 {
        return Err("语句内容须为 1–200 字".into());
    }
    if !matches!(
        input.source.as_str(),
        "builtin" | "hitokoto" | "jinrishici" | "favorites"
    ) {
        return Err("语句来源无效".into());
    }
    let existing: Option<String> = db.query(|conn| {
        conn.query_row(
            "SELECT id FROM favorite_quotes WHERE text=?1",
            [text],
            |row| row.get(0),
        )
        .optional()
    })?;
    if let Some(id) = existing {
        db.query(|conn| conn.execute("DELETE FROM favorite_quotes WHERE id=?1", [&id]))?;
        return Ok(ToggleFavoriteQuoteResult {
            favorited: false,
            items: query_favorite_quotes(db)?,
        });
    }
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().timestamp();
    let author = input
        .author
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.chars().count() <= 120);
    let scene = input
        .scene
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty() && s.chars().count() <= 32);
    db.query(|conn| {
        conn.execute(
            "INSERT INTO favorite_quotes (id,text,author,source,scene,created_at) VALUES (?1,?2,?3,?4,?5,?6)",
            params![id, text, author, input.source, scene, now],
        )
    })?;
    Ok(ToggleFavoriteQuoteResult {
        favorited: true,
        items: query_favorite_quotes(db)?,
    })
}

#[tauri::command]
pub fn list_favorite_quotes(db: State<'_, Database>) -> Result<Vec<FavoriteQuote>, String> {
    query_favorite_quotes(&db)
}

#[tauri::command]
pub fn toggle_favorite_quote(
    db: State<'_, Database>,
    input: FavoriteQuoteInput,
) -> Result<ToggleFavoriteQuoteResult, String> {
    toggle_quote_in_db(&db, input)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_paths_and_image_signatures() {
        assert!(is_safe_file_name("20261214_a1b2c3.jpg"));
        assert!(!is_safe_file_name("../secret.jpg"));
        assert!(!is_safe_file_name("a/b.jpg"));
        assert!(is_safe_id("bing-20261214-a1b2c3"));
        assert!(!is_safe_id("bing/../bad"));

        assert_eq!(detect_image_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), Some("image/jpeg"));
        assert_eq!(detect_image_mime(b"\x89PNG\r\n\x1a\nxxxx"), Some("image/png"));
        assert_eq!(detect_image_mime(b"RIFF1234WEBP"), Some("image/webp"));
        assert_eq!(detect_image_mime(b"<html>bad</html>"), None);
    }

    #[test]
    fn parses_bing_hitokoto_and_jinrishici_payloads() {
        let bing: BingArchiveResponse = serde_json::from_str(
            r#"{"images":[
              {"startdate":"20261214","urlbase":"/th?id=OHR.WinterLake","title":"冬日静湖","copyright":"冬日静湖雪景 (© Bing)"},
              {"startdate":"20261213","urlbase":"/th?id=OHR.CarduelisFlammea_ZH-CN","title":"观鸟爱好者，集合！","copyright":"白腰朱顶雀 (© Marie Read)"},
              {"startdate":"20261212","urlbase":"/th?id=OHR.FourGait_ZH-CN","title":"身形虽小","copyright":"夕阳下的冰岛马 (© Getty)"},
              {"startdate":"20261211","urlbase":"/th?id=OHR.PoinsettiaSparkle_ZH-CN","title":"礼赞节日宠儿","copyright":"一品红植株 (© Getty)"},
              {"startdate":"20261210","urlbase":"/th?id=OHR.ChoptaTrek_ZH-CN","title":"礼赞大自然的巨人","copyright":"喜马拉雅山群峰全景 (© Getty)"},
              {"startdate":"20261209","urlbase":"/th?id=OHR.CheshireDeer_ZH-CN","title":"荒野的呼吸","copyright":"黎明时分的黇鹿 (© Nature Picture Library)"},
              {"startdate":"20261203","urlbase":"/th?id=OHR.CheetahLove_ZH-CN","title":"让野外的斑点身影长存","copyright":"雌猎豹与幼崽 (© Nature Picture Library)"},
              {"startdate":"20261201","urlbase":"/th?id=OHR.ValettaSunrise_ZH-CN","title":"瓦莱塔的黎明","copyright":"瓦莱塔历史名城，马耳他 (© Getty)"},
              {"startdate":"20261130","urlbase":"/th?id=OHR.EmperorAntarctica_ZH-CN","title":"帝企鹅的家园","copyright":"帝企鹅，南极洲 (© Nature Picture Library)"}
            ]}"#,
        )
        .unwrap();
        let items = parse_bing_images(bing);
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].title, "冬日静湖");
        assert_eq!(items[0].scene.as_deref(), Some("snow"));
        assert!(items[0].image_url.starts_with("https://cn.bing.com/th?id=OHR.WinterLake_1366x768.jpg"));
        assert_eq!(items[1].title, "礼赞大自然的巨人");
        assert_eq!(items[1].scene.as_deref(), Some("sunny"));
        assert_eq!(items[2].title, "瓦莱塔的黎明");
        assert_eq!(items[2].scene.as_deref(), Some("sunny"));

        let hito = parse_hitokoto(HitokotoResponse {
            hitokoto: Some("万物皆有裂痕，那是光照进来的地方。".into()),
            from: Some("Anthem".into()),
            from_who: Some("莱昂纳德·科恩".into()),
        })
        .unwrap();
        assert_eq!(hito.author.as_deref(), Some("莱昂纳德·科恩 · 《Anthem》"));

        let poem = parse_jinrishici(JinrishiciSentenceResponse {
            data: Some(JinrishiciData {
                content: Some("竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。".into()),
                origin: Some(JinrishiciOrigin {
                    title: Some("定风波".into()),
                    author: Some("苏轼".into()),
                }),
            }),
        })
        .unwrap();
        assert_eq!(poem.author.as_deref(), Some("苏轼《定风波》"));
    }

    #[test]
    fn toggles_favorite_quotes_with_dedup_and_removal() {
        let db = Database::for_test();
        let added = toggle_quote_in_db(
            &db,
            FavoriteQuoteInput {
                text: "  晴空万里，微风不燥。 ".into(),
                author: Some("LumiDesk".into()),
                source: "builtin".into(),
                scene: Some("sunny".into()),
            },
        )
        .unwrap();
        assert!(added.favorited);
        assert_eq!(added.items.len(), 1);
        assert_eq!(added.items[0].text, "晴空万里，微风不燥。");

        let removed = toggle_quote_in_db(
            &db,
            FavoriteQuoteInput {
                text: "晴空万里，微风不燥。".into(),
                author: None,
                source: "builtin".into(),
                scene: None,
            },
        )
        .unwrap();
        assert!(!removed.favorited);
        assert!(removed.items.is_empty());

        assert!(toggle_quote_in_db(
            &db,
            FavoriteQuoteInput {
                text: "   ".into(),
                author: None,
                source: "builtin".into(),
                scene: None,
            },
        )
        .is_err());
    }

    #[test]
    fn prunes_stale_bing_cache_files_only() {
        let dir = std::env::temp_dir().join(format!("lumidesk-bing-prune-{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("index.json"), "{}").unwrap();
        fs::write(dir.join("keep.jpg"), [0xFF, 0xD8, 0xFF]).unwrap();
        fs::write(dir.join("stale.jpg"), [0xFF, 0xD8, 0xFF]).unwrap();

        prune_bing_files(
            &dir,
            &[BingWallpaperMeta {
                id: "bing-1".into(),
                title: "t".into(),
                credit: "".into(),
                start_date: "20261214".into(),
                file_name: "keep.jpg".into(),
                scene: Some("sunny".into()),
                image_url: "https://cn.bing.com/keep.jpg".into(),
            }],
        );
        assert!(dir.join("index.json").exists());
        assert!(dir.join("keep.jpg").exists());
        assert!(!dir.join("stale.jpg").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
