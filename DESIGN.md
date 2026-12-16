# LumiDesk 2.0 工程实施与产品设计方案（DESIGN.md）

> **文档定位**：本项目唯一架构、视觉、交互与接口真相源（当前已对齐 `v2.1.0` 现行实现）。  
> **产品定位**：面向 Windows 10/11 的**贴边即现实景桌面效率侧栏 + 零打扰精简信息小窗**，100% 本地存储、零账号、离线核心全可用。

---

## 1. 产品形态与核心体验约束

采用**「右侧贴边触发条（`8 × 60 px` / 可见 `3 × 48 px`，悬停 `6 × 52 px`）↔ 右侧竖向亚克力玻璃栏（`384 px` 自适应高度）↔ 精简信息小窗（`288 × 132 px`）」**三态流体架构（主窗与小窗复用同一个 `main` WebView2，零额外内存开销）：

| 维度 | 强制设计规范 |
| --- | --- |
| **空间布局** | 主侧栏紧贴屏幕右缘（`384 px` 宽、随屏幕工作区高度自适应 `560--804 px`）；不遮挡顶部浏览器与 IDE 标签栏 |
| **主题 ⊥ 天气解耦** | **4 套 Fluent Win11 语义主题**（`obsidian-dark` / `abyss-teal` / `graphite-amber` / `frost-light` / `system`）全局唯一控制亚克力玻璃底板、卡片、控件与文字可读性；**天气与氛围层**独立控制实景风景图、Canvas 粒子与治愈语句 |
| **三态交互引擎** | `overlay`（右侧贴边呼出或热键顶层滑出，默认离开 `320 ms` 自动收回，支持顶栏一键锁定常驻）、`mini`（`288 × 132 px` 桌面精简浮窗，可自由拖动与置顶切换）、`hidden`（隐藏态仅保留可选右侧贴边细条，支持彻底隐形热区） |
| **城市定位策略** | **国内直连 IP 自动定位独立开关 + 全国 3,577 区县离线检索**：`cityMode` 为 `"auto"` 时允许临时手动切城，但在重启、点击刷新天气或满 30 分钟后自动按 IP 跟随回当前位置；关闭自动定位开关后置 `"manual"` 永久锁定所选区县 |
| **内容克制与零打扰** | 必应每日壁纸仅保留纯自然风景并优先匹配当前实时天气（缺失时自动回落内置对应天气实景），支持一键收藏与拉黑屏蔽；治愈短句只写温和应景语句，禁止说教文案；快捷项支持桌面直接拖入与原生文件/目录选择弹窗 |

---

## 2. 技术栈、依赖清单与目录结构

### 2.1 技术栈与核心依赖

**前端（`src/`）**：
- 核心框架：`react` (19.x)、`react-dom`、`typescript` (5.x)、`vite` (6.x)、`tailwindcss` (4.x)
- 状态与图标：`zustand`、`lucide-react`
- 离线历法：`lunar-typescript`（离线精准计算任意年份农历、天干地支、生肖、24 节气、宜忌与传统节日）
- 测试：`vitest`、`@testing-library/react`、`jsdom`

**后端（`src-tauri/`，Rust + Tauri v2）**：
- Tauri 插件：`tauri` (`tray-icon`)、`tauri-plugin-dialog`、`tauri-plugin-global-shortcut`、`tauri-plugin-single-instance`
- 数据、网络与图像：`rusqlite` (`bundled`，SQLite WAL)、`reqwest` (`json`, `gzip`, `rustls-tls`)、`serde` / `serde_json`、`base64`、`sha2`、`uuid`、`chrono`、`image` (`png`, `webp`)
- Windows 原生 API：`windows`、`windows-core`、`windows-registry`、`webview2-com`（DWM 描边控制、DPI/多屏工作区定位、`AttachThreadInput` 置顶前置、DPAPI 加密、`SHQueryUserNotificationState` 全屏检测、Shell 图标提取与 OLE 拖放目标补注）

### 2.2 系统分层架构

```mermaid
flowchart LR
    subgraph Frontend["前端渲染层 · React 19 + TS + Tailwind v4"]
        MainView["主窗口 (main · 384px 侧栏 / 288×132 精简小窗)<br/>实景天气与 3 天预报 · 日历↔月历<br/>快捷启动舱 · 可排序待办 · 滑入抽屉"]
        EdgeView["贴边热区窗 (edge · 8×60)<br/>悬停/点击呼出 · 上下拖动记位 · 可隐形"]
        AmbientStore["氛围与轮换引擎 (stores/ambient.ts)<br/>必应纯风景天气池 · 108 句 + 在线语句<br/>隐藏停帧与零耗电定时轮换"]
        Services["src/services/ 强类型 IPC 封装"]
    end

    subgraph Backend["Rust 系统与本地内核 · src-tauri"]
        WinEngine["window/ 贴边与小窗引擎<br/>透明 Win32 窗口 · AttachThreadInput 置顶<br/>全局热键 · 全屏避让 · OLE DropTarget 补注"]
        WeatherSvc["weather/ 天气与定位调度<br/>国内直连 IP 定位 · 3577 区县规范化<br/>Open-Meteo 实况+3日预报 · 可选 QWeather"]
        AmbientSvc["commands/ambient.rs 氛围内容引擎<br/>必应纯风景过滤与 15 日缓存 · 收藏/屏蔽<br/>Hitokoto 双节点 · 今日诗词 v2"]
        ShortcutSvc["shortcut/ Shell 启动引擎<br/>原生弹窗 · .lnk/.url 校验与解析<br/>Shell 高清 WebP 图标提取"]
        StorageSvc["storage/ SQLite WAL & Config<br/>todos · shortcuts · weather_cache<br/>favorites · blocked · 原子 config.json"]
    end

    Frontend <-->|"Tauri IPC Command / Event (严格 CSP)"| Backend
```

### 2.3 工程目录结构

```text
LumiDesk/
├── AGENTS.md / DESIGN.md / ROADMAP.md / README.md
├── assets/                         # README 展示图
├── guides/                         # INSTALL.md / USAGE.md
├── src/
│   ├── main.tsx                    # 按窗口 label (main | edge) 挂载对应视图
│   ├── MainView.tsx                # 侧栏与精简小窗状态切换及抽屉编排
│   ├── assets/weather/             # 9 张内置轻量化天气实景图（WebP/JPG）
│   ├── components/                 # TooltipLayer, FieldPopup, SelectField
│   ├── data/                       # cnLocations.json (3577 区县), holidays.json
│   ├── theme/                      # tokens.css, particles.ts, weatherPhotos.ts, weatherQuotes.ts (108 句)
│   ├── services/                   # window, weather, ambient, shortcut, todo, calendar, config
│   ├── stores/                     # runtime, weather, workspace, ambient
│   └── features/
│       ├── weather/                # WeatherStage, WeatherCanvasEngine, CityPickerSheet
│       ├── calendar/               # TodayCalendarCard, FullCalendarSheet, lunarHelper
│       ├── shortcuts/              # QuickLaunchCard, AddShortcutSheet
│       ├── todos/                  # TodoStreamCard, TodoEditSheet, ScheduleField, todoModel
│       ├── mini/                   # MiniWidgetView (288×132 精简小窗)
│       ├── edge/                   # EdgeTriggerView (右侧贴边热区)
│       └── settings/               # SettingsSheet
└── src-tauri/
    ├── tauri.conf.json             # 窗口声明 (main, edge)、CSP 与 NSIS 配置
    └── src/
        ├── main.rs                 # 插件、单实例、托盘菜单、命令注册
        ├── window/                 # manager, win32_effects, drop_target, fullscreen, startup
        ├── weather/                # mod, geolocate, open_meteo, qweather
        ├── shortcut/               # mod, icon_extract
        ├── storage/                # db, config, backup
        └── commands/               # config, todos, ambient, calendar, dialogs
```

---

## 3. Windows 贴边侧栏与精简小窗引擎

采用**双窗口配置 + 主窗复用小窗**：

| 窗口 Label | 逻辑尺寸 | 窗口属性 | 出现时机 |
| --- | --- | --- | --- |
| `main`（侧栏态 `overlay`） | `384 × 560..804` | 无边框透明、`skipTaskbar`、开启 `dragDropEnabled` | 贴边唤出 / 热键 `Alt + Space` / 托盘点击 |
| `main`（小窗态 `mini`） | `288 × 132` | 复用同一 WebView2 切换尺寸与可选置顶，自由拖动记忆坐标 | 点击顶栏最小化或托盘「切换精简小窗」 |
| `edge`（右侧贴边条） | `8 × 60`（视觉 `3 × 48`，悬停 `6 × 52`） | 按需创建、紧贴屏幕右缘、支持上下拖动与彻底隐形热区 | `edgeTriggerEnabled` 开启且主窗隐藏、非独占全屏时 |

### 关键防坑机制
1. **后台 0% CPU 与低内存目标**：主窗隐藏后立即广播 `lumi://visibility { visible: false }` 冻结 Canvas、CSS 呼吸动画、时钟与图文轮换计时器，并通知 WebView2 切换 `COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW`；唤出时即时恢复 `IsVisible` 与正常内存目标。
2. **离开自动收回与防误收护栏**：默认离开侧栏区域 `320 ms` 自动收回，但按住鼠标左键拖动、打开原生文件/备份弹窗（`ignore_blur_lock`）、停留在添加快捷启动抽屉（`blur_pinned`）、外部文件拖放悬停或开启顶栏锁定（`mainLocked`）时严格阻止收回。
3. **WebView2 OLE 拖放恢复（`drop_target.rs`）**：监听 `NavigationCompleted` 并在展开/打开添加抽屉时向重建后的 `Chrome_RenderWidgetHostHWND` 补注 `IDropTarget`，保证桌面 `.lnk`/`.url`/文件拖入始终可用。
4. **全屏静默避让**：检测到独占全屏应用时自动隐藏右侧贴边热区，退出全屏恢复。

---

## 4. 动态氛围系统、天气与治愈图句

### 4.1 主题解耦与安全 CSP
- WebView CSP 严格限制 `connect-src ipc: http://ipc.localhost; img-src 'self' data:`，所有外部网络请求（天气、IP 定位、必应壁纸、一言、今日诗词）全部由 Rust 后端在白名单域名内发起，图片以本地缓存 + Data URL 返回前端。

### 4.2 必应纯风景过滤、天气匹配、收藏与屏蔽
- **纯风景双层过滤**：拉取 `cn.bing.com` 近 15 天壁纸时，结合中英文关键词精准排除鸟类、野生动物、昆虫、单株花草、人像特写（避免单字误杀如「喜马拉雅」「马耳他」），只保留山川湖海、雪境极光、云雾日出等风光主题，并自动清理超出近 15 天的旧缓存文件。
- **天气场景优先匹配**：为每张必应纯风景推断 `scene` 标签（`sunny / rain / snow / mist / storm / starry`）；当前实时天气有对应必应纯风景时优先展示，缺失时优先展示当前天气对应的内置实景图（内置 9 张），再接其余必应风景轮播。
- **收藏与屏蔽**：心形收藏的必应图永久落盘至 `wallpapers/favorites/`（取消收藏自动清理文件）；点击「不再显示此图」写入 `blocked_wallpapers` 永久过滤。

### 4.3 治愈语句与定时轮换
- 本地 6 场景共 108 句治愈短句；在线支持 **Hitokoto 一言**（`v1.hitokoto.cn` 与 `international.v1.hitokoto.cn` 双节点容灾）与 **今日诗词 v2**（本地持久化 `jinrishici.token`），支持「混合随机 / 内置 / 一言 / 今日诗词 / 仅看收藏」与一键语句收藏。
- 自动轮换周期支持 `off / 15m / 30m / 1h / period (早中晚夜) / daily`，窗口隐藏时零定时器，唤出时比对时间戳平滑交叉淡入切换。

### 4.4 城市定位与天气数据
- **IP 定位**：国内直连优先（`myip.ipip.net` + `whois.pconline.com.cn` 含 GBK 解码，海外源兜底），通过内置 `cnLocations.json`（34 省 / 392 市 / 3,577 区县）规范化中文地名与坐标。
- **天气实况与 3 天预报**：默认免 Key 的 **Open-Meteo**（30 分钟 SQLite 缓存），可选 **和风天气**（`/v7/weather/now`、`/v7/weather/3d`、`/airquality/v1/current`，API Key 经 Windows DPAPI 加密存储）。

---

## 5. 四大主模块与精简小窗规格

- **实景天气与时钟卡**：`HH:mm` 时钟、位置胶囊、天气胶囊、悬停工具（换图 / 屏蔽 / 收藏）、治愈短句 + 心形收藏、湿度/AQI/体感三联卡（点击温度区原位切换 3 天预报）。
- **精简信息小窗（`288 × 132 px`）**：时间/日期农历、单行 `11 px` 治愈句（点击换句）、右上角「置顶 / 一键刷新 / 展开」三钮、左下角悬停浮出详细实况与明后天预报、右下角悬停浮出按当前排序的前 3 条未办预览（点击待办胶囊直达展开侧栏）。
- **今日日历 ↔ 完整假期月历**：离线阴阳历、干支生肖、宜忌、2026--2027 法定休/班与普通周末角标、节假日直达、滚轮翻月（220 ms 节流）、选日查看与新建待办、支持 `holidays.json` 覆盖。
- **分类快捷启动舱**：`全部 / 应用 / 目录 / 网页`、桌面拖入与原生选择、Shell 高清 WebP 图标缓存、PointerEvent 拖拽重排、安全启动校验。
- **待办事项**：今日进度条、`未办 / 今日 / 全部 / 高优 / 已办` 五视角（默认 `未办`）、关键词/标签搜索、**6 种排序模式**（`smart / due / priority / created_desc / created_asc / manual`）与手动 PointerEvent 拖拽落库 `sort_order`、速记 `#标签` 与排期胶囊、多行 2,000 字内容与折叠补充备注、星标置顶。

---

## 6. 本地存储、数据结构与 IPC 契约

### 6.1 数据目录（`%LOCALAPPDATA%\LumiDesk\`）

```text
%LOCALAPPDATA%\LumiDesk\
├── lumidesk.db               # SQLite WAL (user_version = 2)
├── config.json               # 原子写入偏好与停靠配置
├── holidays.json             # 可选外部休/班表覆盖
├── icons\                    # 快捷项 WebP 图标缓存
├── wallpapers\
│   ├── bing\                 # 必应纯风景缓存索引与近 15 天图片
│   ├── favorites\            # 永久保留的已收藏必应风景图
│   └── jinrishici.token      # 今日诗词客户端令牌
└── backups\                  # JSON 导出备份
```

### 6.2 SQLite Schema（`user_version = 2` 无损增量建表）

- `todos`：`id, title, tag, note, priority, pinned, due_date, due_time, is_completed, completed_at, sort_order, created_at, updated_at`
- `shortcuts`：`id, name, target_path, target_type, icon_cache_key, sort_order, created_at`
- `weather_cache`：`city_key, city_name, latitude, longitude, provider, payload_json, fetched_at`
- `favorite_wallpapers`：`id, source, title, credit, scene, file_name, asset_key, created_at`
- `favorite_quotes`：`id, text (UNIQUE), author, source, scene, created_at`
- `blocked_wallpapers`：`id, created_at`

### 6.3 核心 Tauri IPC 命令契约

| 模块 | Commands |
| --- | --- |
| **窗口与配置** | `show_main_window`、`hide_main_window`、`enter_mini_window`、`main_scene_ready`、`set_blur_pinned`、`get_layer_state`、`start_edge_drag`、`start_main_drag`、`get_config`、`save_config`、`open_data_directory` |
| **天气与定位** | `auto_locate_city`、`set_city_mode`、`search_cities`、`set_manual_city`、`get_weather`、`get_cached_weather`、`get_holidays_override` |
| **氛围图句与收藏** | `fetch_bing_wallpapers`、`load_wallpaper_data`、`list_favorite_wallpapers`、`toggle_favorite_wallpaper`、`block_wallpaper`、`fetch_online_quote`、`list_favorite_quotes`、`toggle_favorite_quote` |
| **快捷启动与弹窗** | `pick_local_file`、`pick_local_folder`、`list_shortcuts`、`add_shortcut`、`delete_shortcut`、`launch_shortcut`、`reorder_shortcuts`、`shortcut_presets` |
| **待办与备份** | `get_active_todo_count`、`list_todos`、`upsert_todo`、`toggle_todo`、`toggle_pin_todo`、`delete_todo`、`clear_completed_todos`、`reorder_todos`、`export_backup_json`、`import_backup_json` |

**后端广播事件**：`lumi://visibility`、`lumi://layer-state`、`lumi://config-changed`、`lumi://weather-updated`、`lumi://todos-changed`、`lumi://shortcut-dropped`、`lumi://drag-over`、`lumi://open-panel`。

---

## 7. 验证与打包基线

- **前端**：`corepack pnpm typecheck && corepack pnpm test && corepack pnpm build`
- **后端**：`cargo check` 与 `cargo test`（不传 `--target`，复用 `src-tauri/target/{debug,release}`）
- **安装包**：`corepack pnpm tauri build --bundles nsis`，产物位于 `src-tauri/target/release/bundle/nsis/`，体积目标 `<= 12 MB`（当前 `v2.1.0` 为 `4.37 MiB`）。
