# LumiDesk 2.0 工程实施与产品设计方案（DESIGN.md）

> **文档定位**：本项目唯一架构、视觉、交互与接口真相源（可直接作为端到端编码实施规格书）。  
> **产品定位**：面向 Windows 10/11 的**实景动态天气微景观 + 零打扰高效桌面空间**，100% 本地存储、零账号、离线核心全可用。  
> **交互基线原型**：[docs/prototype/index.html](file:///E:/Project/LumiDesk/docs/prototype/index.html)（内置 6 套离线天气实景图 `docs/prototype/assets/weather/*.jpg`）。

---

## 1. 产品形态与核心体验约束

彻底抛弃旧式竖条侧边栏，采用**「顶部灵动微胶囊 ↔ 横向非对称 Bento 氛围画布（`900 × 548 px`）」**双态流体架构：

| 维度 | 强制设计规范 |
| --- | --- |
| **空间布局** | 横向 `900 × 548 px`（左栏 `306 px` 通高天气窗景 + 右栏 `1fr` 上下两行 Bento），主画布一屏零外部滚动条 |
| **主题 ⊥ 天气解耦** | **外观主题（`dark` / `light` / `system`）**全局唯一控制玻璃底板、卡片、文字与微胶囊明暗；**天气场景（6 态）**仅控制窗景实景图、Canvas 粒子与强调色，晴天严禁强行把深色主题变为浅色 |
| **三态无感存在** | `stealth`（0px 隐身热键，默认）、`pill`（顶部 `216 × 38 px` 灵动微胶囊）、`ambient`（Win32 桌面壁纸层沉底，绝不遮挡工作窗口） |
| **城市定位策略** | **自动定位 + 手动搜索锁定双轨并行**：支持一键 IP 自动定位，更支持中英文/拼音手动搜索选择任意城市；一旦用户手动选定即置 `cityMode = "manual"` 锁定，**绝不被不准的 IP 定位覆盖** |
| **内容克制原则** | 天气短句只写应景、治愈、愉悦的优美语句，**严禁出现工作/效率说教文案**；快捷项添加使用 Windows 原生文件/目录选择弹窗，**禁止让用户手敲本地路径** |

---

## 2. 技术栈、依赖清单与目录规划

### 2.1 技术栈与推荐依赖（锁定范围，不随意引重型包）

**前端（`src/`）**：
- 核心框架：`react` (19.x)、`react-dom`、`typescript` (5.x)、`vite` (6.x)、`tailwindcss` (4.x)
- 状态与图标：`zustand`（轻量全局状态）、`lucide-react`（线性统一图标）
- 离线历法：`lunar-typescript`（离线精准计算任意年份农历月日、天干地支、生肖、24 节气、传统节日，避免不同系统 WebView2 `Intl` 差异）
- 测试：`vitest`、`@testing-library/react`

**后端（`src-tauri/`，Rust + Tauri v2）**：
- 框架与官方插件：
  - `tauri = "2"`（启用 `tray-icon`）
  - `tauri-plugin-dialog = "2"`（Windows 原生文件/文件夹选择对话框）
  - `tauri-plugin-global-shortcut = "2"`（全局热键注册与动态重绑）
  - `tauri-plugin-autostart = "2"`（当前用户 `HKCU\...\Run` 开机自启）
  - `tauri-plugin-single-instance = "2"`（防双开：二次启动直接唤醒已有实例）
  - `tauri-plugin-opener = "2"`（安全打开 URL 与本地路径，或结合 Win32 `ShellExecuteW`）
- 数据、网络与图像处理：
  - `rusqlite = { version = "0.32", features = ["bundled"] }`（SQLite WAL 持久化）
  - `reqwest = { version = "0.12", default-features = false, features = ["json", "rustls-tls"] }`
  - `serde` / `serde_json`、`uuid`、`chrono`、`thiserror`
  - `image`（仅启 `png`/`webp` feature，用于将提取的 Windows 图标转为 WebP 缓存）
- Windows 原生 API：
  - `windows` crate（按需启用精简 features：`Win32_Foundation`、`Win32_UI_WindowsAndMessaging`、`Win32_UI_Shell`、`Win32_Graphics_Dwm`、`Win32_Graphics_Gdi`、`Win32_Security_Cryptography`）

### 2.2 系统分层架构

```mermaid
flowchart LR
    subgraph Frontend["前端渲染层 · React 19 + TS + Tailwind v4"]
        MainView["主画布窗口 (main · 900×548)<br/>实景天气窗 · 日历卡↔全幅月历<br/>分类快捷舱 · 增强待办流 · 滑出抽屉"]
        PillView["微胶囊窗口 (pill · 216×38)<br/>微缩天象 Canvas · 温度 · 时间 · 待办角标"]
        Canvas["60fps Canvas 天气粒子引擎<br/>监听 lumi://visibility 自动停帧"]
        Services["src/services/ 强类型 IPC 封装"]
    end

    subgraph Backend["Rust 系统与本地内核 · src-tauri"]
        WinEngine["window/ 三态双窗引擎<br/>透明 Win32 窗口 · WorkerW 沉底<br/>全局热键 · 全屏避让 · 弹窗与拖放防误收"]
        WeatherSvc["weather/ 天气与定位调度<br/>IP 自动定位 · Open-Meteo 搜城与天气<br/>可选 QWeather · 30m SQLite 缓存"]
        ShortcutSvc["shortcut/ Shell 启动引擎<br/>原生文件/目录弹窗 · .lnk 解析<br/>Shell 图标提取转 WebP · 秒启"]
        StorageSvc["storage/ SQLite WAL & Config<br/>todos · shortcuts · weather_cache<br/>config.json · JSON 备份导入导出"]
    end

    Frontend <-->|"Tauri IPC Command / Event"| Backend
```

### 2.3 工程目录结构（实施时严格遵循）

```text
LumiDesk/
├── AGENTS.md
├── DESIGN.md
├── ROADMAP.md
├── docs/prototype/
│   ├── index.html                  # 视觉与交互基线原型
│   └── assets/weather/*.jpg        # 原始 6 套天气实景图（构建前转 WebP 至 src/assets/weather/）
├── src/
│   ├── main.tsx                    # 根据窗口 label (main | pill) 挂载对应视图
│   ├── theme/
│   │   ├── tokens.css              # 外观主题(dark/light) ⊥ 天气场景(6态) CSS 变量
│   │   └── weatherQuotes.ts        # 6 种天气 × 3 句以上治愈系应景短句库
│   ├── assets/weather/             # 6 张压缩后的 WebP 实景图（单张 <= 180 KB）
│   ├── data/holidays.json          # 离线法定休假(休)/调休(班)年度配置表（2026-2027）
│   ├── services/                   # 唯一允许调用 invoke()/listen() 的强类型封装层
│   │   ├── windowService.ts
│   │   ├── weatherService.ts
│   │   ├── shortcutService.ts
│   │   ├── todoService.ts
│   │   └── configService.ts
│   ├── stores/                     # Zustand stores (config, weather, todos, shortcuts, ui)
│   └── features/
│       ├── weather/                # WeatherStage, WeatherCanvasEngine, CityPickerSheet
│       ├── calendar/               # TodayCalendarCard, FullCalendarSheet, lunarHelper
│       ├── shortcuts/              # QuickLaunchCard, AddShortcutSheet
│       ├── todos/                  # TodoStreamCard, TodoEditSheet
│       ├── settings/               # SettingsSheet
│       └── pill/                   # AmbientPillView (独立微胶囊窗口视图)
└── src-tauri/
    ├── tauri.conf.json             # 双窗口声明 (main, pill) + NSIS 打包配置
    └── src/
        ├── main.rs / lib.rs        # 插件注册、单实例、托盘菜单、全局热键初始化
        ├── window/
        │   ├── manager.rs          # 三态状态机、多屏光标定位、blur 防误收锁
        │   ├── win32_effects.rs    # DWM 描边与圆角控制、鼠标状态、WS_EX_TOOLWINDOW
        │   ├── desktop_layer.rs    # WorkerW / HWND_BOTTOM 桌面沉底与 Win+D 兼容
        │   └── fullscreen.rs       # SHQueryUserNotificationState 全屏检测
        ├── weather/
        │   ├── mod.rs              # 缓存调度 + WMO 代码映射
        │   ├── geolocate.rs        # IP 自动定位（主备源 + 3s 超时降级）
        │   ├── open_meteo.rs       # 免费免 Key 搜城 + 实时天气 + 空气质量
        │   └── qweather.rs         # 可选和风天气适配器（DPAPI 加密 Key）
        ├── shortcut/
        │   ├── mod.rs              # 路径合法性校验、.lnk 解析、ShellExecuteW 启动
        │   └── icon_extract.rs     # IShellItemImageFactory / SHGetFileInfoW 提取转 WebP
        ├── storage/
        │   ├── db.rs               # SQLite WAL 初始化、迁移、todos/shortcuts/weather_cache CRUD
        │   ├── config.rs           # config.json 原子读写与默认值合并
        │   └── backup.rs           # JSON 导出与去重/覆盖导入
        └── commands/               # 暴露给前端的所有 #[tauri::command]
```

---

## 3. Windows「三态无感」双窗口引擎详细设计

采用**双原生窗口架构**（`main` 画布窗 + `pill` 微胶囊窗），避免单窗反复缩放引起 WebView2 重排闪烁：

| 窗口 Label | 逻辑尺寸 | 窗口属性 | 出现时机 |
| --- | --- | --- | --- |
| `main` | `900 × 548` | `decorations: false`, `transparent: true`, `skipTaskbar: true`, `resizable: false`, `visible: false` | `stealth` 热键呼出 / `pill` 点击展开 / `ambient` 常驻桌面层 |
| `pill` | `216 × 38` | `decorations: false`, `transparent: true`, `skipTaskbar: true`, `alwaysOnTop: true`, **按需动态创建/销毁** | 仅当 `presenceMode == "pill"` 时创建，且仅在 `main` 隐藏、非全屏应用时显示于主屏顶部居中（`y = 12px`）；切回 `stealth` / `ambient` 时立即销毁以节省 WebView2 内存 |

### 3.1 三态状态机与关键防坑规则

1. **隐身热键态（`stealth`，默认）与冷启动性能约束**：
   - 冷启动默认处于 `stealth` 模式时，**不得预创建 `pill` 窗口**（仅初始化 `main`）；前端 `MainView` 同步挂载（禁止 `React.lazy` 拖慢首次展开），并预解码当前天气的 1 张 WebP；首屏初始化完成 1~2 秒后主动调用 WebView2 `SetMemoryUsageTargetLevel(LOW)`，同时确保首次展开 `< 80 ms` 且冷启动隐身态内存 `<= 65 MB`。
   - 全局热键触发 `toggle_main_window()`：先通过 Win32 `GetCursorPos` + `MonitorFromPoint` 获取当前光标所在显示器工作区（`rcWork`，自动扣除任务栏），计算居中坐标并考虑 `scale_factor` 定位，然后 `show()` + `set_focus()` + 广播 `lumi://visibility { visible: true }`。
   - 失焦收回监听 `WindowEvent::Focused(false)`。普通失焦延迟 120 ms 复查。若左键持续按住，每 80 ms 复查，最多等待 15 秒。松开后留出 150 ms 处理拖放事件。重新聚焦或收到投放会取消待执行的收回。添加快捷启动抽屉打开期间通过 `set_blur_pinned` 防止失焦收回。
   - **【关键防坑】原生弹窗防误收锁（`ignore_blur_lock: AtomicBool`）**：在调用 `pick_local_file`、`pick_local_folder`、`export_backup_json`、`import_backup_json` 唤起 Windows 原生对话框前，Rust 必须置 `ignore_blur_lock = true`，对话框关闭返回后再重置为 `false` 并重新聚焦 `main`；否则点击浏览文件时窗口失焦会直接把自己隐藏！
2. **顶部灵动微胶囊态（`pill`）**：
   - `main` 隐藏时自动显示 `pill`；点击 `pill`（或可选开启悬停停顿 `hoverDelayMs` 防误触）后隐藏 `pill` 并展开 `main`；`main` 失焦或按 `Esc` 收回时再次恢复显示 `pill`。
   - 时间旁显示本地星期简写，例如「周四」。时间与星期共用随窗口可见性暂停和恢复的时钟。
   - Rust 每 2 秒通过 `SHQueryUserNotificationState` 检查全屏状态：命中 `QUNS_RUNNING_D3D_FULL_SCREEN` / `QUNS_PRESENTATION_MODE` / `QUNS_BUSY` 且开启 `fullscreenSilence` 时自动隐藏 `pill`，退出全屏后自动恢复。
3. **桌面氛围贴层态（`ambient`）**：
   - 隐藏 `pill`，将 `main` 通过 Win32 `WorkerW` 挂载（向 `Progman` 发送 `0x052C` 查找桌面图标层之下的 `WorkerW` 并 `SetParent`）或降级为 `SetWindowPos(HWND_BOTTOM)` + `WS_EX_NOACTIVATE` + 拦截 `WM_WINDOWPOSCHANGING` 禁止置顶，确保任意工作窗口最大化始终覆盖在 LumiDesk 之上，且按 `Win + D` 回桌面时不会消失。
   - 切回 `stealth` 或 `pill` 时安全解除 `SetParent(0)` 恢复独立顶层悬浮窗。
4. **DWM 材质与系统托盘**：
   - 主窗与微胶囊的透明原生窗口关闭 DWM 圆角与边框。玻璃和圆角由前端渲染，主窗为 26 px，微胶囊为 999 px。
   - 系统托盘左键单击：在 `stealth`/`pill` 下切换显示 `main`；右键菜单提供：`显示 / 隐藏 LumiDesk`、`隐身热键模式`、`顶部灵动微胶囊`、`桌面氛围沉底层`、`退出`。

---

## 4. 动态氛围视觉系统与天气 / 城市协议

### 4.1 外观主题 ⊥ 天气微景观解耦规范
- 根容器同时挂载 `data-appearance="dark" | "light"` 与 `data-weather="rain" | "snow" | "sunny" | "mist" | "storm" | "starry"`。
- `data-appearance` 唯一控制面板底色、卡片底色、输入框、文字、边框、阴影与微胶囊明暗；`data-weather` 仅控制窗景实景图、Canvas 粒子与强调色（`--accent` / `--accent-soft`）。
- 6 套本地实景风景图（由 `docs/prototype/assets/weather/*.jpg` 转 WebP 放入 `src/assets/weather/`，单张 `<= 180 KB`）采用双 `<img>` Crossfade（850ms）无缝切换 + 慢呼吸微缩放（隐藏态 `animation-play-state: paused`），设置中提供 `weatherPhotoEnabled` 开关随时回退纯净渐变。
- 天气短句严格采用**治愈系优美风景短句**（每种天气内置 >= 3 句，轻点切换），**禁止任何工作提醒或说教文案**。

### 4.2 城市选择：自动定位 + 手动搜索锁定（核心闭环）

为解决 IP 定位经常漂移到省会或运营商归属地的问题，必须同时支持自动定位与手动精准搜索锁定：

1. **双模式状态**：`config.cityMode` 取值为 `"auto"` 或 `"manual"`。
   - **首次启动**：默认尝试一次自动定位；若失败或离线，自动降级至默认城市（如北京/濮阳）并提示可手动切换。
   - **用户点击左上角 `📍 城市名 ▾`**：滑出「城市选择抽屉（`CityPickerSheet`）」，包含：
     - **一键「自动定位」**：调用 Rust `auto_locate_city`，依次尝试主备免 Key IP 地理源（主：`https://ipwho.is/?lang=zh-CN`，备：`https://ipapi.co/json/`，单次超时 `3s`），成功后写入经纬度与城市名，置 `cityMode = "auto"` 并刷新天气；
     - **手动搜索框（防抖 `300ms`）**：调用 Rust `search_cities(keyword)`，在线请求 **Open-Meteo Geocoding API**（`https://geocoding-api.open-meteo.com/v1/search?name={q}&count=10&language=zh&format=json`）支持中文/拼音搜索全国省市区县；若离线则无缝回退检索前端内置的中国主要城市离线词库；
     - **最近 / 常用城市快选胶囊**：读取 `config.recentCities`（最多保留 6 个），一键切换；
     - **手动锁定铁律**：一旦用户从搜索结果或最近城市中点击选定城市，立即写入 `cityMode = "manual"` 并持久化到 `config.json`，后续重启或定时刷新天气**绝不再触发 IP 自动定位覆盖用户选择**。

### 4.3 天气数据源与 WMO 代码精确映射

**默认免 Key 源（Open-Meteo）**：
- 实况与三天预报使用同一次请求：`https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=3`
- 空气质量（AQI）：`https://air-quality-api.open-meteo.com/v1/air-quality?latitude={lat}&longitude={lon}&current=european_aqi,us_aqi`
- **30 分钟缓存策略**：请求前查 `weather_cache`，若 `now - fetched_at < 1800` 且非手动强刷则直接返回缓存；网络异常时自动返回最近一次缓存并置 `isStale: true`（界面轻提示离线缓存）。

**确定性 WMO `weather_code` + `is_day` → 6 大微景观映射表**：

| WMO `weather_code` | 含义 | 映射场景 (`scene`) | 中文天气名 |
| --- | --- | --- | --- |
| `0`, `1`, `2`（且 `is_day == 1`） | 晴 / 少云 / 多云（白天） | `sunny` | 晴 / 多云 |
| `0`, `1`, `2`（且 `is_day == 0`） | 晴 / 少云 / 多云（夜间） | `starry` | 晴夜 / 夜间多云 |
| `3`, `45`, `48` | 阴 / 雾 / 冻雾 | `mist` | 阴 / 雾 |
| `51..=67`, `80..=82` | 毛毛雨 / 小中大雨 / 冻雨 / 阵雨 | `rain` | 小雨 / 中雨 / 大雨 / 阵雨 |
| `71..=77`, `85`, `86` | 小中大雪 / 雪粒 / 阵雪 | `snow` | 小雪 / 中雪 / 大雪 |
| `95`, `96`, `99` | 雷暴 / 雷阵雨伴冰雹 | `storm` | 雷阵雨 |

**可选和风天气（QWeather）**：设置中切换 `weatherProvider = "qweather"` 时显示 API Key 与 API Host 输入项；实况与逐日预报须调用和风官方标准 Web API **`/v7/weather/now`** 与 **`/v7/weather/3d`**（`location={lon:.2},{lat:.2}&lang=zh`，`X-QW-Api-Key` 请求头，注意 `humidity` 返回百分数字符串勿再乘 100），空气质量调用 `/airquality/v1/current/{lat:.4}/{lon:.4}`；Key 在 Rust 侧使用 Windows DPAPI（`CryptProtectData`）加密后存入本地配置，严禁明文落盘或打印日志。

---

## 5. 四大功能模块实施规格

### 5.1 实景天气与时钟卡（左栏 `306 px`）
- 实时 `HH:mm` 等宽轻字重时钟（`56px`）、公历星期与农历、城市胶囊（点击滑出 `CityPickerSheet`）、气温与今日高低温、治愈系短句卡（点击换一句）、湿度/AQI/体感三联卡；隐藏态暂停时钟轮询，唤醒瞬间立即同步系统时间。
- 点击右侧温度区，底部三联卡原位切换为今天、明天、后天的预报，显示天气图标、天气状况与最高／最低温。再次点击或按 `Esc` 回到实况。预报与实况统一刷新并缓存，按选定城市的日期展示，过期预报不再显示。

### 5.2 今日日历卡片 ↔ 全幅增强月历（右上左卡）
- **卡片态**：展示选定日（默认今日）的大号阳历日、星期、年月与年内第几周、精准农历月日与干支生肖（`lunar-typescript`）、法定休假（绿标 `休`）/调休补班（红标 `班`）、节气/节日、距下个法定假期倒计时、宜忌与当日待办计数；选定非今日日期时显示「回今天」。
- **全幅增强月历抽屉（点击卡片滑出）**：7 列大格显示阳历、农历或节气节日、右上角 `休`/`班` 和左上角待办圆点。正文滚轮向下翻到下月，向上翻到上月，节流间隔 220 ms。顶部按钮支持翻月和直达国庆、元旦、春节、清明、五一。普通双休日显示淡色 `休` 角标，详情和今日日历卡显示「周末休」，法定节假日与调休补班优先。选中日期后可在卡片上查看并联动待办，或为该日新建待办。
- **法定休/班表**：内置 `src/data/holidays.json`（按 `YYYY-MM-DD -> { type: "rest" | "work", name: string }` 维护），同时支持读取 `%LOCALAPPDATA%\LumiDesk\holidays.json` 覆盖更新。

### 5.3 分类快捷启动舱（右上右卡）
- 分类胶囊：`全部 / 应用 / 目录 / 网页`；3 列微玻璃磁贴带类型角标、名称单行完整展示；支持拖拽重排（持久化 `sort_order`）与整理模式删除。
- **原生弹窗添加抽屉**：分段切换 `应用 / 文件` · `本地目录` · `常用网页`。
  - 前两类展示点击/拖拽投放区，点击分别调 `pick_local_file` / `pick_local_folder`（均受 `ignore_blur_lock` 保护），选定后自动填充去后缀名称并由 Rust 提取高清图标转 WebP 缓存到 `%LOCALAPPDATA%\LumiDesk\icons\<sha256>.webp`；同时支持从桌面拖入文件到窗口直接触发添加。
  - 网址类展示 URL 输入框，校验 `http://` 或 `https://` 协议合法性。
- 点击启动调用 `launch_shortcut(id)`：校验路径合法性（拦截 UNC、`file://`、ADS 流等非法路径；解析 `.lnk` 时校验目标本地可执行文件/目录存在且非高危脚本，**允许安全启动带常规参数的常见桌面 `.lnk` 快捷方式**）后通过 `ShellExecuteW` 启动；在 `stealth`/`pill` 模式下启动成功后自动隐藏 `main`。

### 5.4 增强型极速待办流（右下通栏）
- 标题栏：今日完成进度微条（`done/total`）+ 视角切换（`今日 / 全部 / 高优 / 已办`）+ 行内搜索框 + 已办清空按钮。
- 极速录入条：左侧循环优先级色点（高/中/低），输入按 Enter 秒建，正则 `/#([^\s#]+)/` 自动提取首标签并清理正文，右侧快捷日期预设（今天/明天/本周，若日历已锁定某日则默认写入该日）。
- 列表与详情：置顶星标（`★`）排在最前，次按优先级与截止时间排序；支持勾选完成、备注微标提示、点击条目滑出详情抽屉编辑标题/优先级/标签/日期/提醒时间/多行备注。

---

## 6. 本地存储、数据结构与 IPC 契约

### 6.1 数据目录（`%LOCALAPPDATA%\LumiDesk\`）与旧版残留清理规则

```text
%LOCALAPPDATA%\LumiDesk\
├── lumidesk.db          # SQLite (PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;)
├── config.json          # 用户偏好与城市配置
├── holidays.json        # 可选外部覆盖的法定休/班表
├── icons\               # 快捷项提取的 WebP 图标缓存
└── backups\             # 用户导出的 JSON 备份文件
```

> **旧版 WPF 残留清理规则（已获东东明确授权）**：  
> 旧版 LumiDesk（WPF）已卸载且**不做任何旧数据兼容迁移**。无论在开发/验收实施阶段还是 2.0 首次启动初始化阶段，若检测到 `%LOCALAPPDATA%\LumiDesk\` 中存在旧版残留文件（包括 `user_version != 2` 的旧 `LumiDesk.db` 及其 `-wal` / `-shm` 附属文件、`weather_cache.json`、旧版 `logs/` 与旧版图标缓存），**直接删除清理这些旧版残留文件并重新初始化 LumiDesk 2.0 的 `lumidesk.db` 与 `config.json`**，严禁因检测到旧库而弹窗报错退出。

### 6.1.1 品牌与安装包图标规范（已交付至 `src-tauri/icons/`）
- **主应用图标**：`src-tauri/icons/icon.ico`（7 档透明尺寸 `16~256px`）及 `32x32.png`、`128x128.png`、`128x128@2x.png`，用于应用窗口、任务栏、桌面快捷方式与系统托盘。
- **NSIS 安装包专属图标**：`src-tauri/icons/installer.ico`，已在 `src-tauri/tauri.conf.json` 中通过 `bundle.windows.nsis.installerIcon` 显式绑定，构建安装包时不得覆盖回占位图标。

### 6.2 SQLite Schema

```sql
CREATE TABLE IF NOT EXISTS todos (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  tag          TEXT,
  note         TEXT,
  priority     INTEGER NOT NULL DEFAULT 1, -- 0=low, 1=mid, 2=high
  pinned       INTEGER NOT NULL DEFAULT 0, -- 0=false, 1=true
  due_date     TEXT,                       -- YYYY-MM-DD
  due_time     TEXT,                       -- HH:mm
  is_completed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS shortcuts (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  target_path    TEXT NOT NULL,
  target_type    TEXT NOT NULL,            -- app | folder | url
  icon_cache_key TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS weather_cache (
  city_key     TEXT PRIMARY KEY,           -- "{lat:.2},{lon:.2}"
  city_name    TEXT NOT NULL,
  latitude     REAL NOT NULL,
  longitude    REAL NOT NULL,
  provider     TEXT NOT NULL,              -- open_meteo | qweather
  payload_json TEXT NOT NULL,
  fetched_at   INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_todos_query ON todos (is_completed, pinned DESC, due_date, priority DESC);
CREATE INDEX IF NOT EXISTS idx_shortcuts_sort ON shortcuts (sort_order ASC);
```

### 6.3 `config.json` 完整 Schema

```json
{
  "presenceMode": "stealth",
  "hotkey": "Alt+Space",
  "pillHoverExpand": false,
  "pillHoverDelayMs": 220,
  "appearance": "dark",
  "glassOpacity": 0.78,
  "weatherPhotoEnabled": true,
  "weatherFxEnabled": true,
  "weatherFxIntensity": "normal",
  "fullscreenSilence": true,
  "autoStart": false,
  "weatherProvider": "open_meteo",
  "qweatherHost": "",
  "qweatherKeyEncrypted": "",
  "cityMode": "auto",
  "city": {
    "name": "濮阳",
    "region": "河南省 · 濮阳市",
    "lat": 35.762,
    "lon": 115.029
  },
  "recentCities": [
    { "name": "濮阳", "region": "河南省 · 濮阳市", "lat": 35.762, "lon": 115.029 }
  ]
}
```

### 6.4 完整 Tauri IPC 命令契约（前后端唯一接口约定）

所有命令统一返回 `Result<T, String>`，前端通过 `src/services/` 封装调用：

| 模块 | Command 名称 | 入参 | 返回 DTO |
| --- | --- | --- | --- |
| **配置与窗口** | `get_config` | 无 | `AppConfig` |
| | `save_config` | `patch: Partial<AppConfig>` | `AppConfig`（内部同步热键/自启/三态） |
| | `set_presence_mode` | `mode: "stealth" \| "pill" \| "ambient"` | `()` |
| | `show_main_window` / `hide_main_window` | 无 | `()` |
| | `main_scene_ready` | 无 | `()`（主窗景预解码完成后，延迟切换 WebView2 内存目标） |
| | `set_blur_pinned` | `pinned: boolean` | `()`（添加快捷启动抽屉开闭时更新失焦保护） |
| | `open_data_directory` | 无 | `()`（通过资源管理器打开本地数据目录） |
| **城市与天气** | `auto_locate_city` | 无 | `CityLocation`（并更新配置为 `auto`） |
| | `search_cities` | `keyword: string` | `CityLocation[]` |
| | `set_manual_city` | `city: CityLocation` | `AppConfig`（置 `cityMode = "manual"` 并记入 `recentCities`） |
| | `get_weather` | `forceRefresh: boolean` | `WeatherSnapshot`（含 `scene`, `temp`, `tempMin`, `tempMax`, `feelsLike`, `humidity`, `aqi`, `aqiLevel`, `weatherText`, `isStale`, `fetchedAt` 及 `forecast`，旧缓存的 `forecast` 为 `null`） |
| | `get_cached_weather` | 无 | `WeatherSnapshot \| null`（仅查询 SQLite，用于冷启动窗景预解码） |
| **快捷启动** | `list_shortcuts` | 无 | `ShortcutItem[]`（含 `iconDataUrl` 或 `asset://` 本地缓存路径） |
| | `pick_local_file` | 无 | `PickedTarget \| null`（自动开启 `ignore_blur_lock`） |
| | `pick_local_folder` | 无 | `PickedTarget \| null`（自动开启 `ignore_blur_lock`） |
| | `add_shortcut` | `input: CreateShortcutInput` | `ShortcutItem`（自动提取并缓存图标） |
| | `reorder_shortcuts` | `orderedIds: string[]` | `()` |
| | `delete_shortcut` | `id: string` | `()` |
| | `launch_shortcut` | `id: string` | `()`（`stealth`/`pill` 模式下成功后自动隐藏） |
| **待办与备份** | `list_todos` | 无 | `TodoItem[]` |
| | `upsert_todo` | `input: UpsertTodoInput` | `TodoItem` |
| | `toggle_todo` | `id: string` | `TodoItem` |
| | `toggle_pin_todo` | `id: string` | `TodoItem` |
| | `delete_todo` | `id: string` | `()` |
| | `clear_completed_todos` | 无 | `number`（删除条数） |
| | `export_backup_json` | 无 | `string \| null`（调原生保存对话框，受 `ignore_blur_lock` 保护） |
| | `import_backup_json` | `mode: "merge" \| "replace"` | `{ todosCount: number, shortcutsCount: number }` |

**后端主动广播事件**：
- `lumi://visibility`：`{ window: "main" | "pill", visible: boolean }`（前端据此冻结/恢复 Canvas、呼吸动画与时钟轮询）
- `lumi://weather-updated`：`WeatherSnapshot`（同步更新 `main` 与 `pill` 两个窗口）
- `lumi://todos-changed`：`{ activeCount: number }`（同步更新 `pill` 待办角标）

---

## 7. 验收指标与真机回归 Checklist

### 7.1 量化指标
- 热键呼出 / 微胶囊展开延迟 `< 80 ms`，无白屏闪烁；
- 隐藏态后台 CPU `0%`，内存 `<= 65 MB`（主进程 + WebView2 合计）；
- 展开可见时动态天气 Canvas 稳定 `60 fps`；
- NSIS 安装包体积 `<= 12 MB`（含 6 张 WebP 实景天气图）。

### 7.2 必过验证命令与真机回归项
- 代码检查与单测：`pnpm typecheck && pnpm test && pnpm build`；`cd src-tauri && cargo check && cargo test`。
- 真机桌面回归（8 项全过方可视为第一版完成）：
  1. 隐身态热键在光标所在屏幕居中呼出，点外部 / 按 `Esc` / 启应用自动收回；
  2. 点击「添加快捷项 → 浏览文件/目录」弹出 Windows 原生框时，主窗口**不会**因失焦意外隐藏；
  3. 顶部灵动微胶囊在深/浅主题下均清晰可读，且进入全屏视频/游戏自动隐藏；
  4. 桌面沉底态下，最大化任意窗口完全覆盖 LumiDesk，且 `Win + D` 回桌面仍正常显示；
  5. 城市自动定位可用，且手动搜索切换任意城市后重启软件**保持手动锁定城市不被覆盖**；
  6. 切换深色/浅色主题 × 6 种天气场景，主题明暗始终严格一致，实景图与 Canvas 粒子丝滑联动；
  7. 断网冷启动时时钟、阴阳历与法定休班、快捷启动、待办、内置实景图 100% 可用，天气降级展示缓存；
  8. 导出 JSON 备份、清空数据后再导入，待办与快捷项完整无损恢复。
