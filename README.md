# LumiDesk

<p align="center">
  <img src="LumiDesk/icon/lumidesk1.png" alt="LumiDesk Logo" width="120">
</p>

<p align="center">
  <b>Windows 11 桌面侧边助手</b><br>
  让重要信息触手可及，让日常效率自然提升
</p>

<p align="center">
  <a href="#功能特性">功能特性</a> •
  <a href="#截图">截图</a> •
  <a href="#安装">安装</a> •
  <a href="#构建">构建</a> •
  <a href="#技术栈">技术栈</a>
</p>

---

## 简介

**LumiDesk** 是一款运行于 Windows 11 的桌面侧边助手应用，以悬浮面板形式常驻桌面边缘，集成**时钟天气**、**内置日历**、**待办事项**、**快捷启动**等核心功能。

在日常使用电脑时，我们频繁遇到这些场景：
- 想查看天气或日期，却要先最小化当前窗口、打开浏览器、搜索信息
- 桌面堆满快捷方式图标，真正找某个应用时反而眼花缭乱
- 临时想到一件待办，手头没有顺手记录的地方，转眼就忘
- 侧边工具要么功能单一，要么占用一整块屏幕区域，遮挡工作区

LumiDesk 的设计初衷正是为了解决这些细碎却高频的痛点。它采用贴边吸附设计，默认悬停于屏幕右侧，平时只占用极窄空间，需要时快速展开。所有数据本地存储于 SQLite，无需联网即可使用核心功能，隐私完全自主可控。

---

## 功能特性

### 时钟天气 + 内置日历

> **痛点**：工作中经常需要确认日期、星期或查看天气来决定出行安排，但每次都要打开手机或打开浏览器搜索，打断当前工作流。
>
> **价值**：LumiDesk 在面板顶部实时展示时间、日期、星期与天气信息，让你无需切换窗口即可一目了然掌握时间与天气，安排日程更高效。

- 实时显示当前时间、日期、星期
- 内置日历视图，方便查看整月日期与快速定位
- 集成和风天气 API，支持自动定位或手动设置城市
- 30 分钟智能缓存，网络异常时自动降级显示缓存数据
- 当前温度、天气描述、空气质量、湿度、最高/最低温度一应俱全

<p align="center">
  <img src="images/主程序.png" alt="主程序界面" width="360">
  <img src="images/内置日历.png" alt="内置日历" width="360">
</p>

### 待办事项

> **痛点**：工作学习中常有临时任务或重要日程需要记录，但手机备忘录不够便捷，纸质便签容易丢失，最终遗漏关键事项。
>
> **价值**：LumiDesk 在侧边面板提供随时可访问的待办列表，支持快速记录、优先级标记与到期提醒，成为你桌面上的可靠记忆助手，从此告别"忘事"焦虑。

- 快速添加今日待办，支持 Enter 键一键提交
- 优先级标记（低 / 中 / 高），重要事项一眼识别
- 到期日期预设（今天 / 明天 / 后天 / 本周 / 自定义）
- 完成状态切换，已办事项自动显示删除线
- 滑动删除与编辑弹窗，操作流畅自然
- 按到期日期智能筛选与排序
- **支持备份为 JSON 文件**，重装系统或迁移数据时一键导出导入，无需担心数据丢失

<p align="center">
  <img src="images/待办事项列表.png" alt="待办事项列表" width="360">
  <img src="images/添加待办事项.png" alt="添加待办事项" width="360">
</p>

### 快捷启动

> **痛点**：桌面上快捷方式越堆越多，找应用时需要在密密麻麻的图标中翻找；频繁使用的文件夹和文件 buried 在深层目录中，每次打开都要逐级导航。
>
> **价值**：LumiDesk 在侧边栏提供精简的快捷启动区，将你最常用的应用、文件夹、文件集中收纳。一键直达，无需在桌面和文件资源管理器中反复翻找，启动效率大幅提升。

- 添加应用程序（.exe / .lnk）、文件夹或任意文件
- 自动提取应用图标并本地缓存，视觉直观
- 网格布局，可同时显示 9 个快捷项
- 点击图标即可快速打开对应应用、文件夹或文件

<p align="center">
  <img src="images/快捷方式.png" alt="快捷启动" width="360">
</p>

### 侧边栏交互

> **痛点**：传统工具窗口固定大小，常驻桌面会遮挡工作内容；最小化后又需要多次点击才能找回，体验割裂。
>
> **价值**：LumiDesk 采用创新的贴边吸附与折叠设计，不使用时可收缩为极窄边条，几乎不占空间；鼠标悬停自动展开，随时可用又不打扰，真正做到"挥之即来，挥之即去"。

- **贴边吸附**：拖动至屏幕左右边缘自动对齐，无需手动微调
- **折叠展开**：收起为 40px 窄条，悬停或点击自动展开到最近保存的宽度
- **面板宽度**：自由拖拽调整（320px ~ 520px），适应不同屏幕与个人习惯
- **置顶显示**：默认始终保持在最上层，也可在设置中关闭

<p align="center">
  <img src="images/收缩状态.png" alt="收缩状态" width="80">
</p>

### 个性化设置

> **痛点**：大多数工具只提供简单的黑白主题，无法满足用户对桌面美感的个性化追求；窗口样式与整体桌面风格格格不入，看着别扭。
>
> **价值**：LumiDesk 提供丰富的主题色彩与窗口自定义选项，让侧边栏与你的壁纸、桌面风格完美融合。无论是清新淡雅还是深沉内敛，总能找到属于你的配色。

- **多种主题颜色**：香芋紫、克莱因蓝、莫兰迪粉、抹茶绿、冬青绿、浅灰、深灰、黑色
- **面板透明度**：30% ~ 100% 无级调节，毛玻璃效果随心控制
- **面板宽度**：320px ~ 520px 自由拖拽，找到最舒适的尺寸
- **主题跟随系统**：自动适配 Windows 浅色 / 深色模式
- 开机自启、窗口置顶等细节选项

<p align="center">
  <img src="images/设置界面.png" alt="设置界面" width="360">
</p>

### 系统集成

- 系统托盘：双击显示/隐藏，右键菜单快捷操作，关闭按钮默认最小化到托盘
- 开机自启：可选随 Windows 启动，无需手动打开
- 数据本地存储于 SQLite，隐私可控，无需联网即可使用核心功能

<p align="center">
  <img src="images/和风天气api.png" alt="和风天气 API 配置" width="360">
</p>

---

## 截图

| 主程序 | 内置日历 |
|--------|---------|
| ![主程序](images/主程序.png) | ![内置日历](images/内置日历.png) |

| 待办事项列表 | 添加待办事项 |
|-------------|-------------|
| ![待办事项列表](images/待办事项列表.png) | ![添加待办事项](images/添加待办事项.png) |

| 快捷启动 | 设置界面 |
|---------|---------|
| ![快捷方式](images/快捷方式.png) | ![设置界面](images/设置界面.png) |

| 收缩状态 | 和风天气 API |
|---------|-------------|
| ![收缩状态](images/收缩状态.png) | ![和风天气api](images/和风天气api.png) |

---

## 安装

### 系统要求

| 项目 | 要求 |
|------|------|
| 操作系统 | Windows 10 v1903+ / Windows 11 |
| 运行时 | [.NET 9 桌面运行时](https://dotnet.microsoft.com/download/dotnet/9.0) |
| 架构 | x64 / x86 / ARM64 |

### 通过 Release 安装

1. 前往 [Releases](https://github.com/Happyeveryweek/LumiDesk/releases) 页面
2. 下载最新版本的 `LumiDesk_Setup_*.exe`
3. 运行安装程序，按向导完成安装

### 便携模式

直接下载 Release 中的便携版压缩包，解压到任意目录后运行 `LumiDesk.exe` 即可。

---

## 构建

### 环境准备

- [Visual Studio 2022](https://visualstudio.microsoft.com/) 或 [Rider](https://www.jetbrains.com/rider/)
- [.NET 9 SDK](https://dotnet.microsoft.com/download/dotnet/9.0)
- Windows 10 v1903+ 或 Windows 11

### 克隆与编译

```powershell
# 克隆仓库
git clone https://github.com/Happyeveryweek/LumiDesk.git
cd LumiDesk

# 还原依赖并构建
dotnet restore
dotnet build --configuration Release

# 运行
dotnet run --project LumiDesk
```

### 运行测试

```powershell
dotnet test
```

---

## 技术栈

| 技术 | 用途 |
|------|------|
| [.NET 9](https://dotnet.microsoft.com/) | 运行时与基础框架 |
| [WPF](https://learn.microsoft.com/dotnet/desktop/wpf/) | UI 框架 |
| [Wpf.Ui](https://github.com/lepoco/wpfui) | Windows 11 风格控件库 |
| [CommunityToolkit.Mvvm](https://github.com/CommunityToolkit/dotnet) | MVVM 框架与源生成器 |
| [Microsoft.Data.Sqlite](https://learn.microsoft.com/dotnet/standard/data/sqlite/) | SQLite 数据库访问 |
| [Hardcodet.NotifyIcon.Wpf](https://github.com/HavenDV/Hardcodet.NotifyIcon.Wpf) | 系统托盘图标 |

---

## 项目结构

```
LumiDesk/
├── LumiDesk/                 # 主程序
│   ├── Controls/             # 自定义控件
│   ├── Helpers/              # 工具类与转换器
│   ├── Models/               # 数据模型
│   ├── Services/             # 业务逻辑服务
│   ├── ViewModels/           # MVVM ViewModels
│   ├── Views/                # XAML 视图与窗口
│   ├── Resources/            # 主题、图标资源
│   └── icon/                 # 应用图标与天气图标字体
├── LumiDesk.Tests/           # 单元测试项目
├── docs/                     # 设计文档与开发计划
├── images/                   # 截图资源
├── installer/                # 安装程序
├── LICENSE                   # MIT 许可证
└── README.md
```

---

## 配置说明

首次启动时，LumiDesk 会自动创建本地数据目录：

```
%LOCALAPPDATA%\LumiDesk\
├── LumiDesk.db          # SQLite 数据库
├── weather_cache.json   # 天气缓存
├── icons\               # 提取的图标缓存
└── logs\                # 运行日志
```

### 天气 API 配置

天气功能需要配置和风天气 API Key：

1. 前往 [和风天气开发平台](https://dev.qweather.com/) 注册并创建应用获取 API Key
2. 打开 LumiDesk 设置页面 → 填入 API Key → 保存
3. 支持个人 API Host 配置

---

## 贡献

欢迎提交 Issue 和 Pull Request！

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add some amazing feature'`)
4. 推送分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

### 开发规范

- 遵循现有代码风格，使用 `ImplicitUsings` 和文件级命名空间
- 新功能请补充对应的单元测试
- 确保 `dotnet build` 和 `dotnet test` 通过后再提交

---

## 许可证

本项目基于 [MIT](LICENSE) 许可证开源。

---

## 致谢

- 天气图标由 [QWeather Icons](https://github.com/qwd/Icons) 提供
- UI 控件由 [Wpf.Ui](https://github.com/lepoco/wpfui) 提供
- 部分系统图标来自 [Icons8](https://icons8.com/)

---

<p align="center">
  Made with for Windows 11
</p>
