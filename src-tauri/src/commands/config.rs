use crate::{
    storage::config::{read_json, write_json, CONFIG_FILE},
    weather::qweather,
    window::{manager, startup},
};
use serde::{Deserialize, Serialize};
use std::{
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering::SeqCst},
        Mutex,
    },
};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize)]
pub struct WindowPosition {
    pub x: i32,
    pub y: i32,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppConfig {
    pub edge_trigger_enabled: bool,
    pub edge_strip_visible: bool,
    pub edge_trigger_mode: String,
    pub edge_auto_dismiss: bool,
    pub edge_hover_delay_ms: u32,
    pub edge_position_ratio: f64,
    pub main_locked: bool,
    pub mini_always_on_top: bool,
    pub mini_position: Option<WindowPosition>,
    pub main_position: Option<WindowPosition>,
    pub hotkey: String,
    pub appearance: String,
    pub glass_opacity: f64,
    pub weather_photo_enabled: bool,
    pub weather_fx_enabled: bool,
    pub weather_fx_intensity: String,
    pub todo_sort_mode: String,
    pub wallpaper_source: String,
    pub quote_source: String,
    pub ambient_rotation: String,
    pub fullscreen_silence: bool,
    pub auto_start: bool,
    pub weather_provider: WeatherProvider,
    pub qweather_host: String,
    pub qweather_key_encrypted: String,
    pub city_mode: CityMode,
    pub city: CityLocation,
    pub recent_cities: Vec<CityLocation>,
}

impl Default for AppConfig {
    fn default() -> Self {
        let city = CityLocation {
            name: "华龙".into(),
            region: "河南省 · 濮阳市".into(),
            lat: 35.761,
            lon: 115.032,
        };
        Self {
            edge_trigger_enabled: true,
            edge_strip_visible: true,
            edge_trigger_mode: "hover".into(),
            edge_auto_dismiss: true,
            edge_hover_delay_ms: 160,
            edge_position_ratio: 0.5,
            main_locked: false,
            mini_always_on_top: true,
            mini_position: None,
            main_position: None,
            hotkey: "Alt+Space".into(),
            appearance: "obsidian-dark".into(),
            glass_opacity: 0.86,
            weather_photo_enabled: true,
            weather_fx_enabled: true,
            weather_fx_intensity: "normal".into(),
            todo_sort_mode: "smart".into(),
            wallpaper_source: "bing".into(),
            quote_source: "mixed".into(),
            ambient_rotation: "1h".into(),
            fullscreen_silence: true,
            auto_start: false,
            weather_provider: WeatherProvider::OpenMeteo,
            qweather_host: String::new(),
            qweather_key_encrypted: String::new(),
            city_mode: CityMode::Auto,
            recent_cities: vec![city.clone()],
            city,
        }
    }
}

fn normalize_appearance(raw: &str) -> Option<&'static str> {
    match raw {
        "obsidian-dark" | "dark" => Some("obsidian-dark"),
        "abyss-teal" => Some("abyss-teal"),
        "graphite-amber" => Some("graphite-amber"),
        "frost-light" | "light" => Some("frost-light"),
        "system" => Some("system"),
        _ => None,
    }
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherProvider {
    #[default]
    OpenMeteo,
    Qweather,
}

impl WeatherProvider {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::OpenMeteo => "open_meteo",
            Self::Qweather => "qweather",
        }
    }
}

#[derive(Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CityMode {
    #[default]
    Auto,
    Manual,
}

#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct CityLocation {
    pub name: String,
    pub region: String,
    pub lat: f64,
    pub lon: f64,
}

impl CityLocation {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty()
            || self.name.chars().count() > 100
            || self.region.chars().count() > 200
            || !(-90.0..=90.0).contains(&self.lat)
            || !(-180.0..=180.0).contains(&self.lon)
        {
            return Err("城市名称或坐标无效".into());
        }
        Ok(())
    }

    pub fn key(&self) -> String {
        format!("{:.2},{:.2}", self.lat, self.lon)
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigView {
    #[serde(flatten)]
    config: AppConfig,
    qweather_key_configured: bool,
}

fn public(mut config: AppConfig) -> ConfigView {
    let qweather_key_configured = !config.qweather_key_encrypted.is_empty();
    config.qweather_key_encrypted.clear();
    ConfigView {
        config,
        qweather_key_configured,
    }
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigPatch {
    edge_trigger_enabled: Option<bool>,
    edge_strip_visible: Option<bool>,
    edge_trigger_mode: Option<String>,
    edge_auto_dismiss: Option<bool>,
    edge_hover_delay_ms: Option<u32>,
    edge_position_ratio: Option<f64>,
    main_locked: Option<bool>,
    mini_always_on_top: Option<bool>,
    reset_window_positions: Option<bool>,
    hotkey: Option<String>,
    appearance: Option<String>,
    glass_opacity: Option<f64>,
    weather_photo_enabled: Option<bool>,
    weather_fx_enabled: Option<bool>,
    weather_fx_intensity: Option<String>,
    todo_sort_mode: Option<String>,
    wallpaper_source: Option<String>,
    quote_source: Option<String>,
    ambient_rotation: Option<String>,
    fullscreen_silence: Option<bool>,
    auto_start: Option<bool>,
    weather_provider: Option<WeatherProvider>,
    qweather_host: Option<String>,
    qweather_api_key: Option<String>,
}

pub struct ConfigState {
    config: Mutex<AppConfig>,
    path: PathBuf,
    pub city_epoch: AtomicU64,
}

impl ConfigState {
    pub fn load(root: &Path) -> Result<(Self, bool), String> {
        let path = root.join(CONFIG_FILE);
        let loaded = read_json::<AppConfig>(&path)?;
        let first_launch = loaded.is_none();
        let mut config = loaded.unwrap_or_default();
        config.city.validate()?;
        config.recent_cities.retain(|city| city.validate().is_ok());
        config.recent_cities.truncate(6);
        config.appearance = normalize_appearance(&config.appearance)
            .unwrap_or("obsidian-dark")
            .to_owned();
        if !matches!(config.edge_trigger_mode.as_str(), "hover" | "click") {
            config.edge_trigger_mode = "hover".into();
        }
        if !matches!(
            config.todo_sort_mode.as_str(),
            "smart" | "due" | "priority" | "created_desc" | "created_asc" | "manual"
        ) {
            config.todo_sort_mode = "smart".into();
        }
        if !matches!(
            config.wallpaper_source.as_str(),
            "builtin" | "bing" | "favorites"
        ) {
            config.wallpaper_source = "bing".into();
        }
        if !matches!(
            config.quote_source.as_str(),
            "builtin" | "hitokoto" | "jinrishici" | "mixed" | "favorites"
        ) {
            config.quote_source = "mixed".into();
        }
        if !matches!(
            config.ambient_rotation.as_str(),
            "off" | "15m" | "30m" | "1h" | "period" | "daily"
        ) {
            config.ambient_rotation = "1h".into();
        }
        config.edge_hover_delay_ms = config.edge_hover_delay_ms.clamp(80, 1000);
        config.glass_opacity = if config.glass_opacity.is_finite() {
            config.glass_opacity.clamp(0.68, 0.96)
        } else {
            0.86
        };
        config.edge_position_ratio = if config.edge_position_ratio.is_finite() {
            config.edge_position_ratio.clamp(0.12, 0.88)
        } else {
            0.5
        };
        if first_launch {
            write_json(&path, &config)?;
        }
        Ok((
            Self {
                config: Mutex::new(config),
                path,
                city_epoch: AtomicU64::new(0),
            },
            first_launch,
        ))
    }

    fn persist(&self, config: &AppConfig) -> Result<(), String> {
        write_json(&self.path, config)
    }
}

pub fn current(app: &AppHandle) -> AppConfig {
    app.state::<ConfigState>().config.lock().unwrap().clone()
}

#[tauri::command]
pub fn get_config(app: AppHandle) -> Result<ConfigView, String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let config = state.config.lock().unwrap().clone();
    Ok(public(config))
}

fn shortcut(raw: &str) -> Result<Shortcut, String> {
    let parsed: Shortcut = raw
        .trim()
        .parse()
        .map_err(|_| "热键格式无效，如 Alt+Space".to_owned())?;
    if parsed.mods.is_empty() {
        return Err("热键需要至少一个修饰键".into());
    }
    Ok(parsed)
}

pub fn register_default_hotkey(app: &AppHandle) {
    if let Ok(key) = shortcut(&current(app).hotkey) {
        let _ = app.global_shortcut().register(key);
    }
}

pub fn initialize_autostart(app: &AppHandle) {
    if let Ok(enabled) = startup::is_enabled() {
        app.state::<ConfigState>().config.lock().unwrap().auto_start = enabled;
    }
}

fn rebind(app: &AppHandle, old: &str, next: &str) -> Result<(), String> {
    let new_key = shortcut(next)?;
    let old_key = shortcut(old).ok();
    let manager = app.global_shortcut();
    if old_key == Some(new_key) && manager.is_registered(new_key) {
        return Ok(());
    }
    manager
        .register(new_key)
        .map_err(|_| "热键已被占用或无法注册".to_owned())?;
    if let Some(key) = old_key.filter(|key| key != &new_key && manager.is_registered(*key)) {
        if let Err(error) = manager.unregister(key) {
            let _ = manager.unregister(new_key);
            return Err(error.to_string());
        }
    }
    Ok(())
}

fn save_config_now(app: AppHandle, patch: ConfigPatch) -> Result<ConfigView, String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let previous = current(&app);
    let mut next = previous.clone();
    let changed_startup = patch.auto_start.is_some();
    let changed_hotkey = patch.hotkey.is_some();
    macro_rules! apply {
        ($($field:ident),+) => { $(if let Some(value) = patch.$field { next.$field = value; })+ };
    }
    apply!(
        edge_trigger_enabled,
        edge_strip_visible,
        edge_trigger_mode,
        edge_auto_dismiss,
        edge_hover_delay_ms,
        edge_position_ratio,
        main_locked,
        mini_always_on_top,
        hotkey,
        appearance,
        glass_opacity,
        weather_photo_enabled,
        weather_fx_enabled,
        weather_fx_intensity,
        todo_sort_mode,
        wallpaper_source,
        quote_source,
        ambient_rotation,
        fullscreen_silence,
        auto_start,
        weather_provider,
        qweather_host
    );
    let reset_positions = patch.reset_window_positions.unwrap_or(false);
    if reset_positions {
        next.main_position = None;
        next.mini_position = None;
        next.edge_position_ratio = 0.5;
    }
    let Some(normalized_appearance) = normalize_appearance(&next.appearance) else {
        return Err("外观主题设置无效".into());
    };
    next.appearance = normalized_appearance.to_owned();
    if !matches!(next.edge_trigger_mode.as_str(), "hover" | "click")
        || !matches!(
            next.weather_fx_intensity.as_str(),
            "soft" | "normal" | "rich"
        )
        || !matches!(
            next.todo_sort_mode.as_str(),
            "smart" | "due" | "priority" | "created_desc" | "created_asc" | "manual"
        )
        || !matches!(
            next.wallpaper_source.as_str(),
            "builtin" | "bing" | "favorites"
        )
        || !matches!(
            next.quote_source.as_str(),
            "builtin" | "hitokoto" | "jinrishici" | "mixed" | "favorites"
        )
        || !matches!(
            next.ambient_rotation.as_str(),
            "off" | "15m" | "30m" | "1h" | "period" | "daily"
        )
        || !(0.68..=0.96).contains(&next.glass_opacity)
        || !(80..=1000).contains(&next.edge_hover_delay_ms)
        || !next.edge_position_ratio.is_finite()
        || !(0.12..=0.88).contains(&next.edge_position_ratio)
    {
        return Err("外观、位置或贴边触发设置超出范围".into());
    }
    if changed_hotkey {
        next.hotkey = next.hotkey.trim().to_owned();
    }
    if !next.qweather_host.is_empty() {
        next.qweather_host = qweather::host(&next.qweather_host)?;
    }
    if let Some(key) = patch.qweather_api_key {
        next.qweather_key_encrypted = qweather::protect_key(key.trim())?;
    }
    if next.weather_provider == WeatherProvider::Qweather
        && (next.qweather_host.is_empty() || next.qweather_key_encrypted.is_empty())
    {
        return Err("启用和风天气前，请填写 API Host 和 API Key".into());
    }
    if changed_hotkey {
        rebind(&app, &previous.hotkey, &next.hotkey)?;
    }
    if let Err(error) = state.persist(&next) {
        if changed_hotkey {
            let _ = rebind(&app, &next.hotkey, &previous.hotkey);
        }
        return Err(error);
    }
    *state.config.lock().unwrap() = next.clone();
    let changed_window = previous.edge_trigger_enabled != next.edge_trigger_enabled
        || previous.edge_auto_dismiss != next.edge_auto_dismiss
        || previous.main_locked != next.main_locked
        || previous.mini_always_on_top != next.mini_always_on_top
        || previous.fullscreen_silence != next.fullscreen_silence
        || (previous.edge_position_ratio - next.edge_position_ratio).abs() > f64::EPSILON
        || reset_positions;
    let applied = (|| {
        if changed_window {
            manager::sync_config_windows(&app, &previous, &next, reset_positions)?;
        }
        if changed_startup {
            startup::set_enabled(next.auto_start)?;
        }
        Ok(())
    })();
    if let Err(error) = applied {
        *state.config.lock().unwrap() = previous.clone();
        let _ = state.persist(&previous);
        if changed_window {
            let _ = manager::sync_config_windows(&app, &next, &previous, false);
        }
        if changed_hotkey {
            let _ = rebind(&app, &next.hotkey, &previous.hotkey);
        }
        return Err(error);
    }
    if previous.weather_provider != next.weather_provider
        || previous.qweather_host != next.qweather_host
        || previous.qweather_key_encrypted != next.qweather_key_encrypted
    {
        state.city_epoch.fetch_add(1, SeqCst);
    }
    let view = public(next);
    let _ = app.emit("lumi://config-changed", &view);
    Ok(view)
}

#[tauri::command]
pub async fn save_config(app: AppHandle, patch: ConfigPatch) -> Result<ConfigView, String> {
    let (reply, result) = tokio::sync::oneshot::channel();
    let task = app.clone();
    app.run_on_main_thread(move || {
        let _ = reply.send(save_config_now(task, patch));
    })
    .map_err(|error| error.to_string())?;
    result.await.map_err(|_| "设置更新已取消".to_owned())?
}

pub fn toggle_edge_trigger_now(app: AppHandle) -> Result<(), String> {
    let next = !current(&app).edge_trigger_enabled;
    save_config_now(
        app,
        ConfigPatch {
            edge_trigger_enabled: Some(next),
            ..Default::default()
        },
    )
    .map(|_| ())
}

pub fn save_main_position(app: &AppHandle, position: WindowPosition) -> Result<(), String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let mut guard = state.config.lock().unwrap();
    if guard.main_position == Some(position) {
        return Ok(());
    }
    let mut next = guard.clone();
    next.main_position = Some(position);
    state.persist(&next)?;
    *guard = next.clone();
    drop(guard);
    let _ = app.emit("lumi://config-changed", &public(next));
    Ok(())
}

pub fn save_mini_position(app: &AppHandle, position: WindowPosition) -> Result<(), String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let mut guard = state.config.lock().unwrap();
    if guard.mini_position == Some(position) {
        return Ok(());
    }
    let mut next = guard.clone();
    next.mini_position = Some(position);
    state.persist(&next)?;
    *guard = next.clone();
    drop(guard);
    let _ = app.emit("lumi://config-changed", &public(next));
    Ok(())
}

pub fn save_edge_position_ratio(app: &AppHandle, ratio: f64) -> Result<(), String> {
    if !ratio.is_finite() {
        return Err("贴边位置比例无效".into());
    }
    let ratio = ratio.clamp(0.12, 0.88);
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let mut guard = state.config.lock().unwrap();
    if (guard.edge_position_ratio - ratio).abs() < 0.0005 {
        return Ok(());
    }
    let mut next = guard.clone();
    next.edge_position_ratio = ratio;
    state.persist(&next)?;
    *guard = next.clone();
    drop(guard);
    let _ = app.emit("lumi://config-changed", &public(next));
    Ok(())
}

pub fn select_city(
    app: &AppHandle,
    city: CityLocation,
    mode: CityMode,
    expected_epoch: Option<u64>,
) -> Result<ConfigView, String> {
    city.validate()?;
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let mut config = state.config.lock().unwrap();
    if expected_epoch.is_some_and(|epoch| epoch != state.city_epoch.load(SeqCst)) {
        return Err("定位已取消，城市选择已更新".into());
    }
    let mut next = config.clone();
    next.city_mode = mode;
    let key = city.key();
    next.recent_cities.retain(|recent| recent.key() != key);
    next.recent_cities.insert(0, city.clone());
    next.recent_cities.truncate(6);
    next.city = city;
    state.persist(&next)?;
    *config = next.clone();
    state.city_epoch.fetch_add(1, SeqCst);
    drop(config);
    let view = public(next);
    let _ = app.emit("lumi://config-changed", &view);
    Ok(view)
}

pub fn set_city_mode(app: &AppHandle, mode: CityMode) -> Result<ConfigView, String> {
    let state = app.try_state::<ConfigState>().ok_or("本地配置初始化失败")?;
    let mut config = state.config.lock().unwrap();
    if config.city_mode == mode {
        return Ok(public(config.clone()));
    }
    let mut next = config.clone();
    next.city_mode = mode;
    state.persist(&next)?;
    *config = next.clone();
    drop(config);
    let view = public(next);
    let _ = app.emit("lumi://config-changed", &view);
    Ok(view)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_modified_shortcuts_and_rejects_bare_keys() {
        assert!(shortcut("Alt+Space").is_ok());
        assert!(shortcut("Ctrl+Shift+K").is_ok());
        assert!(shortcut("K").is_err());
        assert!(shortcut("Ctrl+").is_err());
    }

    #[test]
    fn normalizes_legacy_and_v2_theme_names() {
        assert_eq!(normalize_appearance("dark"), Some("obsidian-dark"));
        assert_eq!(normalize_appearance("light"), Some("frost-light"));
        assert_eq!(normalize_appearance("abyss-teal"), Some("abyss-teal"));
        assert_eq!(
            normalize_appearance("graphite-amber"),
            Some("graphite-amber")
        );
        assert_eq!(normalize_appearance("system"), Some("system"));
        assert_eq!(normalize_appearance("invalid"), None);
    }

    #[test]
    fn defaults_main_locked_to_false_and_preserves_explicit_flag() {
        assert!(!AppConfig::default().main_locked);
        let legacy: AppConfig = serde_json::from_str("{}").unwrap();
        assert!(!legacy.main_locked);
        let locked: AppConfig = serde_json::from_str(r#"{"mainLocked":true}"#).unwrap();
        assert!(locked.main_locked);
    }
}
