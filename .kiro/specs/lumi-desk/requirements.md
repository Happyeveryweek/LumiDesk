# 需求文档

## 简介

LumiDesk 是一款运行于 Windows 11 的桌面侧边小助手应用，采用 C# + .NET 9 + WPF 开发，并通过 Win32 API（P/Invoke）实现托盘、热键与窗口行为等系统级能力。应用遵循 Fluent Design 设计语言，以右侧悬浮面板形式呈现，集成天气、时钟、便签、待办事项、快捷启动与快速打开文件等功能模块。所有用户数据本地存储于 SQLite 数据库，支持系统托盘最小化、全局热键呼出、开机自启、浅色/深色主题跟随系统等桌面助手体验特性，强调顺滑动效与低卡顿交互。

## 词汇表

- **LumiDesk**：本应用程序的整体系统名称
- **MainWindow**：主面板窗口，承载所有功能卡片的主界面
- **SettingsWindow**：设置页面窗口
- **NoteEditorWindow**：便签编辑弹窗
- **AddShortcutWindow**：添加快捷方式弹窗
- **WeatherService**：负责获取和缓存天气数据的服务
- **ClockService**：负责提供当前时间和日期的服务
- **NoteService**：负责便签数据增删改查的服务
- **TodoService**：负责待办事项数据增删改查的服务
- **ShortcutService**：负责快捷启动项管理的服务
- **DatabaseService**：负责 SQLite 数据库初始化和连接管理的服务
- **SettingsService**：负责读写应用配置的服务
- **StartupService**：负责管理开机自启动注册的服务
- **TrayService**：负责系统托盘图标、菜单与交互的服务
- **HotkeyService**：负责注册与响应全局热键的服务
- **WindowService**：负责窗口置顶、吸附、前台激活、鼠标穿透等窗口行为的服务（基于 Win32 API）
- **WidgetCard**：主面板中的功能卡片组件（时钟、天气、快捷启动、待办、便签）
- **WidgetLayout**：单个 WidgetCard 的布局状态，包含 Order、Height、IsLocked 字段
- **LayoutService**：负责读取、保存与应用 WidgetCard 的排序、尺寸与锁定状态的服务
- **NoteItem**：便签数据模型，包含 Id、Title、Content、Color、CreatedAt、UpdatedAt 字段
- **TodoItem**：待办事项数据模型，包含 Id、Title、IsCompleted、DueDate、CreatedAt、CompletedAt 字段
- **ShortcutItem**：快捷启动项数据模型，包含 Id、Name、Path、Type、IconPath、SortOrder、CreatedAt 字段
- **ShortcutType**：快捷启动项类型枚举，值为 Application（可执行文件或 .lnk 快捷方式）、Folder（文件夹目录）或 File（任意本地文件）
- **AppSettings**：应用配置数据模型，以键值对形式存储于 Settings 表
- **WeatherInfo**：天气信息数据模型，包含城市、温度、天气状态、空气质量、最高/最低温等字段
- **和风天气**：第三方天气数据服务商，提供城市天气、空气质量等 API 接口
- **自动定位**：基于 IP 地址或 Windows 地理位置 API 自动获取用户当前所在城市
- **托盘图标**：系统通知区域（任务栏右下角）显示的 LumiDesk 图标
- **贴边吸附**：窗口拖动至屏幕边缘时自动对齐边缘的行为
- **Fluent Design**：微软 Windows 11 设计语言，特征包括圆角、半透明、毛玻璃、柔和阴影
- **MVVM**：Model-View-ViewModel 架构模式，本项目通过 CommunityToolkit.Mvvm 实现

---

## 需求

### 需求 0：全局质量目标（顺滑 / 美观 / 易改 / 快速开发 / Bug 少）

**用户故事：** 作为用户，我希望 LumiDesk 的交互顺滑、美观且稳定，以便日常长期使用不被卡顿与异常打断；作为开发者，我希望架构清晰可扩展，以便快速迭代并降低缺陷率。

#### 验收标准

1. THE LumiDesk SHALL 将所有网络请求、数据库 IO、文件 IO、模型推理等耗时任务放入后台异步执行，不阻塞 UI 线程。
2. THE LumiDesk SHALL 支持取消正在进行的后台任务（例如天气刷新、数据导入导出），并在 200ms 内响应用户取消操作。
3. THE LumiDesk SHALL 对高频 UI 更新进行节流/合批更新，避免频繁触发布局重排；在持续刷新时界面仍可顺畅滚动与交互。
4. THE LumiDesk SHALL 对列表类 UI（便签列表、待办列表、快捷启动网格）使用虚拟化或分页策略，确保数据量增大时仍保持流畅。
5. THE LumiDesk SHALL 统一主题与控件库风格，界面元素（圆角、阴影、间距、字体）遵循 Fluent Design 规范并与 Windows 11 视觉一致。
6. THE LumiDesk SHALL 使用 MVVM 架构与依赖注入；View 层不包含业务逻辑代码，系统调用与业务调用均通过 Service 层封装。
7. THE LumiDesk SHALL 对关键异常进行捕获并以用户可理解的方式提示；未处理异常不得导致进程直接崩溃。
8. WHEN 用户通过全局热键呼出 MainWindow 时，THEN MainWindow SHALL 在 500ms 内变为可交互状态；WHEN 用户通过热键隐藏 MainWindow 时，THEN MainWindow SHALL 在 300ms 内完成隐藏。
9. WHEN 用户执行 WidgetCard 拖拽排序、调整卡片高度或调整面板宽度时，THEN UI SHALL 保持可交互且不发生明显卡顿或冻结；拖拽过程 SHALL 提供连续的视觉反馈（占位、预览、过渡）。

---

### 需求 1：主窗口与面板布局

**用户故事：** 作为 Windows 11 用户，我希望看到一个贴近屏幕右侧的悬浮面板，以便在不干扰主要工作的情况下快速访问助手功能。

#### 验收标准

1. THE MainWindow SHALL 以无边框、圆角、半透明背景、轻阴影的样式呈现，符合 Fluent Design 风格。
2. THE MainWindow SHALL 默认以 360px 宽、600px 至 720px 高的尺寸显示。
3. THE MainWindow SHALL 支持用户通过拖拽面板左侧边缘调整面板宽度，宽度范围为 320px 至 520px；折叠状态下宽度固定为 40px。
4. WHEN 用户完成面板宽度调整时，THEN THE LumiDesk SHALL 持久化该宽度；WHEN 面板从折叠状态展开时，THEN 面板 SHALL 恢复最近一次保存的宽度。
5. THE MainWindow SHALL 默认定位于屏幕右侧边缘，垂直居中对齐。
6. WHEN 用户拖动 MainWindow 至屏幕右侧边缘时，THE MainWindow SHALL 自动吸附对齐至屏幕右侧边缘。
7. WHEN 用户拖动 MainWindow 至屏幕左侧边缘时，THE MainWindow SHALL 自动吸附对齐至屏幕左侧边缘。
8. THE MainWindow SHALL 默认置顶显示，始终位于其他普通窗口之上；用户可在 SettingsWindow 中关闭置顶。
9. THE MainWindow SHALL 提供折叠/展开功能：展开状态下右侧边缘显示折叠箭头，点击后面板收起为一条 40px 宽的窄条贴边显示。
10. WHEN 面板处于折叠状态时，THEN THE 窄条 SHALL 显示展开箭头图标；用户点击箭头或悬停 500ms 后面板 SHALL 展开至原宽度。
11. THE MainWindow SHALL 在顶部区域显示应用名称"LumiDesk"、设置按钮和最小化按钮。
12. THE MainWindow SHALL 默认按照以下顺序从上至下排列功能卡片：时钟区域（时间、日期、星期）、天气卡片、快捷启动区、待办区、便签区。
13. WHEN 用户点击最小化按钮时，THE MainWindow SHALL 隐藏窗口并在系统托盘保留图标。
14. WHEN 用户点击设置按钮时，THE MainWindow SHALL 打开 SettingsWindow。
15. THE MainWindow SHALL 在展开/折叠、显示/隐藏等状态切换时提供平滑过渡动画，且动画不得阻塞交互操作。
16. THE MainWindow 内每个 WidgetCard SHALL 在右上角提供锁定按钮；默认状态为锁定。
17. WHEN 用户点击解锁按钮后，THEN 该 WidgetCard SHALL 进入可编辑状态，并显示用于调整尺寸的拖拽手柄。
18. WHEN WidgetCard 处于可编辑状态时，THEN 用户 SHALL 可通过拖拽调整该 WidgetCard 的高度；WidgetCard 的宽度 SHALL 跟随面板宽度自动适配；WidgetCard 高度范围为 120px 至 600px。
19. WHEN WidgetCard 处于可编辑状态时，THEN 用户 SHALL 可通过拖拽 WidgetCard 顶部区域调整排序位置；拖拽过程中界面 SHALL 提供顺滑的占位与过渡效果；拖拽接近容器顶部/底部时 SHALL 自动滚动以便跨屏移动。
20. WHEN 用户在拖拽过程中按下 Escape 或在无效区域释放鼠标时，THEN 本次拖拽操作 SHALL 取消且不改变排序。
21. WHEN WidgetCard 处于锁定状态时，THEN 该 WidgetCard SHALL 禁止调整尺寸与排序，且拖拽手柄不可见。
22. WHEN 用户调整 WidgetCard 的尺寸或排序后，THEN THE LumiDesk SHALL 将布局状态持久化，并在下次启动时恢复。

---

### 需求 2：主题系统

**用户故事：** 作为用户，我希望应用界面能自动跟随 Windows 11 系统主题切换浅色/深色模式，以便保持视觉一致性。

#### 验收标准

1. THE LumiDesk SHALL 支持浅色主题和深色主题两种视觉方案。
2. WHEN 应用启动时，THE LumiDesk SHALL 读取当前 Windows 系统主题设置，并应用对应的浅色或深色主题。
3. WHEN Windows 系统主题在运行时发生切换时，THE LumiDesk SHALL 在 1 秒内自动切换至对应主题，无需重启应用。
4. WHERE 用户在 SettingsWindow 中手动指定主题时，THE LumiDesk SHALL 优先使用用户手动指定的主题，忽略系统主题。
5. THE SettingsService SHALL 将用户手动指定的主题偏好持久化存储至 Settings 表。
6. WHEN 应用重启后，THE LumiDesk SHALL 恢复上次保存的主题偏好设置。

---

### 需求 3：时钟模块

**用户故事：** 作为用户，我希望在面板顶部实时看到当前时间、日期和星期，以便随时掌握时间信息。

#### 验收标准

1. THE ClockService SHALL 以每秒一次的频率更新当前时间。
2. THE MainWindow 时钟区域 SHALL 显示格式为"HH:mm:ss"的当前时间、"yyyy年MM月dd日"的当前日期以及当前星期（格式为"星期X"，X 为一至日）。
3. WHEN ClockService 更新时间时，THE MainWindow 时钟区域 SHALL 在 100ms 内完成界面刷新。
4. IF ClockService 发生异常时，THEN THE MainWindow SHALL 显示上一次成功获取的时间，并在时钟区域显示错误提示图标。

---

### 需求 4：天气模块

**用户故事：** 作为用户，我希望在面板上看到当前城市的实时天气信息，以便合理安排出行计划。

#### 验收标准

1. THE WeatherService SHALL 使用和风天气 API 获取天气数据，包含当前温度、天气状态描述、空气质量指数、今日最高温度和最低温度。
2. THE WeatherService SHALL 在应用首次启动时自动获取设备地理位置（基于 IP 或 Windows 地理位置 API），并根据位置确定当前城市。
3. THE MainWindow 天气卡片 SHALL 显示城市名称、天气图标、当前温度（单位：℃）、天气状态描述、今日最高温度和最低温度。
4. THE WeatherService SHALL 将最近一次成功获取的天气数据缓存至本地 JSON 文件（`%LOCALAPPDATA%\LumiDesk\weather_cache.json`），缓存有效期为 30 分钟。
5. WHEN 缓存数据未过期时，THE WeatherService SHALL 直接返回缓存数据，不发起网络请求。
6. WHEN 缓存数据已过期或不存在时，THE WeatherService SHALL 发起网络请求获取最新天气数据。
7. IF 网络请求失败时，THEN THE WeatherService SHALL 返回最近一次缓存的天气数据，并通知界面显示"数据可能已过期"提示。
8. IF 本地无任何缓存数据且网络请求失败时，THEN THE MainWindow 天气卡片 SHALL 显示"天气数据暂不可用"提示文字。
9. THE SettingsService SHALL 将和风天气 API Key 持久化存储至 Settings 表，首次使用时用户需在 SettingsWindow 中配置 API Key。
10. WHEN 用户在 SettingsWindow 中修改城市设置并保存时，THE WeatherService SHALL 立即清除当前缓存并重新获取新城市的天气数据。
11. WHEN 应用启动时，THE WeatherService SHALL 读取 Settings 表中保存的城市名称；IF 未设置城市时，THEN THE WeatherService SHALL 自动定位当前城市。
12. THE SettingsWindow SHALL 提供"自动定位"开关选项，允许用户选择使用自动定位或手动指定城市。

---

### 需求 5：便签模块

**用户故事：** 作为用户，我希望能够快速创建、编辑和删除便签，并为便签设置颜色标签，以便分类管理随手记录的信息。

#### 验收标准

1. THE NoteService SHALL 支持创建新的 NoteItem，并将其持久化存储至 SQLite 数据库的 Notes 表。
2. THE NoteService SHALL 支持更新已有 NoteItem 的 Title、Content、Color 字段，并同步更新 UpdatedAt 字段。
3. THE NoteService SHALL 支持按 Id 删除指定 NoteItem，并从 Notes 表中移除对应记录。
4. THE NoteService SHALL 支持查询所有 NoteItem，按 UpdatedAt 字段降序排列返回。
5. THE MainWindow 便签区 SHALL 以列表形式展示所有便签，每条便签显示标题、内容摘要（最多 50 个字符）和颜色标签。
6. WHEN 用户点击"新建便签"按钮时，THE MainWindow SHALL 打开 NoteEditorWindow，并初始化为空白便签。
7. WHEN 用户点击已有便签条目时，THE MainWindow SHALL 打开 NoteEditorWindow，并加载该便签的完整内容。
8. THE NoteEditorWindow SHALL 提供标题输入框、正文编辑区和颜色选择器。
9. THE NoteEditorWindow 颜色选择器 SHALL 提供至少 6 种预设颜色供用户选择。
10. WHEN 用户在 NoteEditorWindow 中点击"保存"按钮时，THE NoteService SHALL 将便签内容持久化，并关闭 NoteEditorWindow，刷新 MainWindow 便签列表。
11. WHEN 用户在 NoteEditorWindow 中点击"取消"按钮时，THE NoteEditorWindow SHALL 关闭且不保存任何修改。
12. WHEN 用户在 MainWindow 便签列表中右键点击某条便签时，THE MainWindow SHALL 显示包含"编辑"和"删除"选项的上下文菜单。
13. WHEN 用户通过上下文菜单选择"删除"时，THE MainWindow SHALL 显示确认对话框，用户确认后 THE NoteService SHALL 执行删除操作并刷新便签列表。
14. IF NoteService 执行数据库操作失败时，THEN THE MainWindow SHALL 显示包含错误描述的提示信息。

---

### 需求 6：待办事项模块

**用户故事：** 作为用户，我希望能够管理今日待办事项，包括新增、完成标记和删除，以便追踪每日任务进度。

#### 验收标准

1. THE TodoService SHALL 支持创建新的 TodoItem，并将其持久化存储至 SQLite 数据库的 Todos 表，CreatedAt 字段记录创建时间。
2. THE TodoService SHALL 支持将指定 TodoItem 的 IsCompleted 字段更新为 true，并记录 CompletedAt 时间。
3. THE TodoService SHALL 支持将指定 TodoItem 的 IsCompleted 字段更新为 false，并将 CompletedAt 字段置为 null。
4. THE TodoService SHALL 支持按 Id 删除指定 TodoItem，并从 Todos 表中移除对应记录。
5. THE TodoService SHALL 支持查询今日待办列表，返回 DueDate 等于当日日期或 DueDate 为 null 的所有 TodoItem，按 CreatedAt 升序排列。
6. THE MainWindow 待办区 SHALL 以列表形式展示今日待办事项，每条待办显示标题和完成状态复选框。
7. THE MainWindow 待办区 SHALL 将已完成的待办事项以删除线样式区分显示。
8. THE MainWindow 待办区 SHALL 提供文本输入框和"添加"按钮，用于快速新增待办事项。
9. WHEN 用户在输入框中输入待办标题并点击"添加"按钮时，THE TodoService SHALL 创建新 TodoItem，DueDate 设置为当日日期，并刷新待办列表。
10. WHEN 用户在输入框中输入待办标题并按下 Enter 键时，THE TodoService SHALL 执行与点击"添加"按钮相同的操作。
11. WHEN 用户勾选待办事项的复选框时，THE TodoService SHALL 将该 TodoItem 标记为已完成，并刷新待办列表。
12. WHEN 用户取消勾选已完成待办事项的复选框时，THE TodoService SHALL 将该 TodoItem 标记为未完成，并刷新待办列表。
13. WHEN 用户右键点击某条待办事项时，THE MainWindow SHALL 显示包含"删除"选项的上下文菜单。
14. WHEN 用户通过上下文菜单选择"删除"时，THE TodoService SHALL 执行删除操作并刷新待办列表，无需二次确认。
15. IF 待办标题输入框为空时，THEN THE MainWindow 待办区 SHALL 禁用"添加"按钮，阻止创建空标题的待办事项。
16. IF TodoService 执行数据库操作失败时，THEN THE MainWindow SHALL 显示包含错误描述的提示信息。

---

### 需求 7：快捷启动模块

**用户故事：** 作为用户，我希望能够固定常用程序和文件夹到面板，通过点击图标直接启动应用或打开文件夹，以便提升日常工作效率。

#### 验收标准

1. THE ShortcutService SHALL 支持创建新的 ShortcutItem，ShortcutItem 的 Type 字段值为 Application、Folder 或 File，并将其持久化存储至 SQLite 数据库的 Shortcuts 表。
2. THE ShortcutService SHALL 支持按 Id 删除指定 ShortcutItem，并从 Shortcuts 表中移除对应记录。
3. THE ShortcutService SHALL 支持更新 ShortcutItem 的 SortOrder 字段，以持久化用户排序结果。
4. THE ShortcutService SHALL 支持查询所有 ShortcutItem，按 SortOrder 字段升序排列返回。
5. THE MainWindow 快捷启动区 SHALL 以图标网格形式展示快捷启动项，每行最多显示 4 个图标，最多显示 8 个快捷启动项。
6. THE MainWindow 快捷启动区 SHALL 在图标下方显示对应项目的名称，名称超出宽度时截断并显示省略号。
7. WHEN 用户点击 Type 为 Application 的快捷启动图标时，THE LumiDesk SHALL 使用 ShortcutItem 的 Path 字段启动对应的应用程序。
8. WHEN 用户点击 Type 为 Folder 的快捷启动图标时，THE LumiDesk SHALL 使用 Windows 文件资源管理器打开 ShortcutItem 的 Path 字段所指向的文件夹。
9. WHEN 用户点击 Type 为 File 的快捷启动图标时，THE LumiDesk SHALL 使用系统默认关联程序打开 ShortcutItem 的 Path 字段所指向的文件。
10. IF Type 为 Application 的快捷启动项启动失败时（如文件不存在），THEN THE MainWindow SHALL 显示包含错误描述的提示信息。
11. IF Type 为 Folder 的快捷启动项打开失败时（如文件夹路径不存在），THEN THE MainWindow SHALL 显示包含错误描述的提示信息。
12. IF Type 为 File 的快捷启动项打开失败时（如文件路径不存在），THEN THE MainWindow SHALL 显示包含错误描述的提示信息。
13. WHEN 用户点击快捷启动区的"添加"按钮时，THE MainWindow SHALL 打开 AddShortcutWindow。
14. THE AddShortcutWindow SHALL 提供三种添加方式供用户选择：添加应用程序（选择 .exe 文件或 .lnk 快捷方式）、添加文件夹（选择本地文件夹目录）和添加文件（选择任意本地文件）。
15. WHEN 用户在 AddShortcutWindow 中选择"添加应用程序"并选取文件后，THE AddShortcutWindow SHALL 自动提取文件名作为名称，并提取文件图标作为显示图标，ShortcutItem 的 Type 设置为 Application。
16. WHEN 用户在 AddShortcutWindow 中选择"添加文件夹"并选取目录后，THE AddShortcutWindow SHALL 自动提取文件夹名称作为名称，并使用系统文件夹图标作为显示图标，ShortcutItem 的 Type 设置为 Folder。
17. WHEN 用户在 AddShortcutWindow 中选择"添加文件"并选取文件后，THE AddShortcutWindow SHALL 自动提取文件名作为名称，并提取文件图标作为显示图标，ShortcutItem 的 Type 设置为 File。
18. THE AddShortcutWindow SHALL 允许用户修改自动提取的名称，名称长度不超过 50 个字符。
19. WHEN 用户在 AddShortcutWindow 中点击"确认添加"时，THE ShortcutService SHALL 保存新 ShortcutItem，并关闭 AddShortcutWindow，刷新快捷启动列表。
20. WHEN 用户右键点击某个快捷启动图标时，THE MainWindow SHALL 显示包含"删除"选项的上下文菜单。
21. WHEN 用户通过上下文菜单选择"删除"时，THE ShortcutService SHALL 执行删除操作并刷新快捷启动列表，无需二次确认。
22. WHEN 快捷启动项数量已达到 8 个时，THE MainWindow 快捷启动区 SHALL 隐藏"添加"按钮，阻止继续添加。
23. THE MainWindow 快捷启动区 SHALL 支持通过拖拽方式调整快捷启动项的排列顺序，拖拽完成后 THE ShortcutService SHALL 持久化新的排序结果。

---

### 需求 8：数据持久化

**用户故事：** 作为用户，我希望所有便签、待办和快捷启动数据在应用重启后仍然保留，以便持续使用历史数据。

#### 验收标准

1. THE DatabaseService SHALL 在应用首次启动时，在用户本地 `%LOCALAPPDATA%\LumiDesk\` 目录下创建名为"LumiDesk.db"的 SQLite 数据库文件。
2. THE DatabaseService SHALL 在应用启动时自动执行数据库迁移，确保 Notes、Todos、Shortcuts、Settings 四张数据表结构与当前版本定义一致。
3. THE DatabaseService SHALL 按照以下表结构创建 Notes 表：Id（INTEGER PRIMARY KEY AUTOINCREMENT）、Title（TEXT NOT NULL）、Content（TEXT）、Color（TEXT NOT NULL DEFAULT '#FFFFFF'）、CreatedAt（TEXT NOT NULL）、UpdatedAt（TEXT NOT NULL）。
4. THE DatabaseService SHALL 按照以下表结构创建 Todos 表：Id（INTEGER PRIMARY KEY AUTOINCREMENT）、Title（TEXT NOT NULL）、IsCompleted（INTEGER NOT NULL DEFAULT 0）、DueDate（TEXT）、CreatedAt（TEXT NOT NULL）、CompletedAt（TEXT）。
5. THE DatabaseService SHALL 按照以下表结构创建 Shortcuts 表：Id（INTEGER PRIMARY KEY AUTOINCREMENT）、Name（TEXT NOT NULL）、Path（TEXT NOT NULL）、Type（TEXT NOT NULL DEFAULT 'Application'，值为 'Application'、'Folder' 或 'File'）、IconPath（TEXT）、SortOrder（INTEGER NOT NULL DEFAULT 0）、CreatedAt（TEXT NOT NULL）。
6. THE DatabaseService SHALL 按照以下表结构创建 Settings 表：Key（TEXT PRIMARY KEY）、Value（TEXT）。
7. IF 数据库文件损坏或无法访问时，THEN THE DatabaseService SHALL 记录错误日志，并向上层服务抛出包含错误描述的异常。
8. THE DatabaseService SHALL 对所有数据库写操作使用参数化查询，防止 SQL 注入。
9. THE SettingsWindow SHALL 提供"导出数据"功能，WHEN 用户点击"导出数据"按钮时，THE DatabaseService SHALL 将整个 LumiDesk.db 文件复制到用户指定的目录位置。
10. THE SettingsWindow SHALL 提供"导入数据"功能，WHEN 用户点击"导入数据"按钮并选择有效的 LumiDesk.db 文件时，THE DatabaseService SHALL 用该文件覆盖当前数据库文件，并提示用户重启应用以生效。
11. IF 用户选择的导入文件格式不正确或损坏时，THEN THE SettingsWindow SHALL 显示"导入失败：文件格式无效或已损坏"的提示信息，并保留原有数据库不变。
12. WHEN 用户点击"导出数据"或"导入数据"按钮时，THE SettingsWindow SHALL 使用 Windows 文件保存/打开对话框让用户选择目标路径。
13. THE SettingsService SHALL 将 WidgetCard 的布局状态（排序、尺寸、高度、锁定状态）持久化存储至 Settings 表中，Key 为"WidgetLayout"，Value 为 JSON 字符串；应用启动时 SHALL 读取并恢复该布局状态；IF 数据损坏或解析失败时，THEN SHALL 回退至默认布局。
14. THE SettingsService SHALL 将面板宽度持久化存储至 Settings 表中，Key 为"PanelWidth"，Value 为面板宽度像素值；应用启动时 SHALL 读取并恢复该宽度；IF 数据无效时，THEN SHALL 回退至默认宽度 360px。

---

### 需求 9：系统托盘与窗口管理

**用户故事：** 作为用户，我希望 LumiDesk 能最小化到系统托盘，并通过托盘图标快速控制应用，以便在不需要时减少桌面占用。

#### 验收标准

1. THE LumiDesk SHALL 在 Windows 系统通知区域（托盘）显示 LumiDesk 图标。
2. WHEN 用户双击托盘图标时，THE LumiDesk SHALL 显示 MainWindow 并将其置于前台。
3. WHEN MainWindow 已显示且用户双击托盘图标时，THE LumiDesk SHALL 隐藏 MainWindow。
4. WHEN 用户右键点击托盘图标时，THE LumiDesk SHALL 显示包含"显示/隐藏"、"设置"和"退出"选项的上下文菜单。
5. WHEN 用户通过托盘菜单选择"退出"时，THE LumiDesk SHALL 完成数据库连接关闭等清理操作后退出进程。
6. WHEN 用户关闭 MainWindow（点击窗口关闭按钮）时，THE LumiDesk SHALL 最小化到托盘而非退出进程。
7. THE LumiDesk SHALL 确保同一时间只运行一个应用实例；WHEN 用户尝试启动第二个实例时，THE LumiDesk SHALL 激活已运行的实例并将其置于前台。
8. THE LumiDesk SHALL 提供全局热键用于呼出/隐藏 MainWindow；热键可在 SettingsWindow 中配置并持久化。

---

### 需求 10：开机自启动

**用户故事：** 作为用户，我希望能够设置 LumiDesk 随 Windows 开机自动启动，以便每次开机后无需手动打开应用。

#### 验收标准

1. THE SettingsWindow SHALL 提供"开机自启动"开关选项。
2. WHEN 用户在 SettingsWindow 中启用"开机自启动"时，THE StartupService SHALL 在 Windows 注册表 HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run 中写入 LumiDesk 的启动项。
3. WHEN 用户在 SettingsWindow 中禁用"开机自启动"时，THE StartupService SHALL 从注册表中移除 LumiDesk 的启动项。
4. WHEN SettingsWindow 打开时，THE StartupService SHALL 读取注册表当前状态，并同步"开机自启动"开关的显示状态。
5. IF 注册表操作失败时，THEN THE SettingsWindow SHALL 显示包含错误描述的提示信息，并恢复开关至操作前的状态。

---

### 需求 11：设置页面

**用户故事：** 作为用户，我希望通过统一的设置页面管理所有应用配置，以便集中调整 LumiDesk 的行为和外观。

#### 验收标准

1. THE SettingsWindow SHALL 提供以下配置项：主题选择（跟随系统/浅色/深色）、城市设置（文本输入框，配合自动定位开关）、开机自启动开关、窗口置顶开关、全局热键配置、面板透明度调节（滑块控件，范围 30%-100%，默认 85%）、面板宽度调节（滑块控件，范围 320px-520px，默认 360px）、和风天气 API Key 配置、恢复默认布局按钮。
2. WHEN SettingsWindow 打开时，THE SettingsWindow SHALL 从 SettingsService 加载所有当前配置值并填充至对应控件。
3. WHEN 用户点击"保存"按钮时，THE SettingsService SHALL 将所有修改后的配置值持久化至 Settings 表，并关闭 SettingsWindow。
4. WHEN 用户点击"取消"按钮时，THE SettingsWindow SHALL 关闭且不保存任何修改。
5. IF SettingsService 保存配置失败时，THEN THE SettingsWindow SHALL 显示包含错误描述的提示信息，并保持窗口打开。
6. WHEN 用户点击"恢复默认布局"按钮时，THEN THE LumiDesk SHALL 将 WidgetLayout 与 PanelWidth 重置为默认值并立即应用到 MainWindow。

---

### 需求 12：应用架构与工程规范

**用户故事：** 作为开发者，我希望应用遵循 MVVM 架构和既定的目录结构规范，以便代码可维护、可测试、可扩展。

#### 验收标准

1. THE LumiDesk SHALL 采用 MVVM 架构，通过 CommunityToolkit.Mvvm 实现 ViewModel 的属性通知和命令绑定，View 层不包含业务逻辑代码。
2. THE LumiDesk SHALL 按照以下目录结构组织代码：Views/、ViewModels/、Models/、Services/、Data/、Resources/、Helpers/。
3. THE LumiDesk SHALL 使用依赖注入管理 Service 实例的生命周期，各 ViewModel 通过构造函数注入所需 Service。
4. THE LumiDesk 目标框架 SHALL 为 .NET 9，运行平台为 Windows 11（最低支持 Windows 10 版本 1903）。
5. THE LumiDesk SHALL 使用以下 NuGet 包：CommunityToolkit.Mvvm、Microsoft.Data.Sqlite、Hardcodet.NotifyIcon.Wpf、Wpf.Ui 用于 Win11 风格控件（Mica/Acrylic 背景、NavigationView、CardControl 等）。
6. THE LumiDesk SHALL 包含 LumiDesk.Tests 测试项目，覆盖 NoteService、TodoService、ShortcutService 的核心增删改查逻辑，以及 LayoutService 的布局序列化/反序列化与默认回退逻辑。
7. THE DatabaseService SHALL 使用 Microsoft.Data.Sqlite 库操作 SQLite 数据库，所有 SQL 语句使用参数化查询。
8. THE LumiDesk SHALL 将 Win32 API 调用集中封装在 Services/ 或 Helpers/ 下的独立模块中，通过接口对上层隔离，以降低 UI 与系统能力的耦合。
